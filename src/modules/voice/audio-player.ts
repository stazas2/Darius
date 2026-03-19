import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createChildLogger } from '../../infrastructure/logging/index.js';

const log = createChildLogger('audio-player');

let currentProcess: ReturnType<typeof execFile> | null = null;

export function stopPlayback(): void {
  if (currentProcess) {
    currentProcess.kill();
    currentProcess = null;
  }
}

export async function playAudioBuffer(buffer: Buffer, format: string = 'mp3'): Promise<void> {
  stopPlayback();

  const tmpFile = path.join(os.tmpdir(), `darius-tts-${Date.now()}.${format}`);
  fs.writeFileSync(tmpFile, buffer);

  return new Promise<void>((resolve, reject) => {
    // Use PowerShell to play audio on Windows
    currentProcess = execFile('powershell', [
      '-NoProfile', '-Command',
      `Add-Type -AssemblyName PresentationCore; $player = New-Object System.Windows.Media.MediaPlayer; $player.Open([Uri]::new('${tmpFile.replace(/\\/g, '/')}')); $player.Play(); Start-Sleep -Milliseconds ($player.NaturalDuration.TimeSpan.TotalMilliseconds + 500); $player.Close()`,
    ], (err) => {
      currentProcess = null;
      try { fs.unlinkSync(tmpFile); } catch { /* ignore */ }

      if (err) {
        log.warn({ err: err.message }, 'Playback error');
        reject(err);
      } else {
        resolve();
      }
    });
  });
}
