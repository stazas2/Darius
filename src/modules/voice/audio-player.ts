import { execFile, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createChildLogger } from '../../infrastructure/logging/index.js';

const log = createChildLogger('audio-player');

let currentProcess: ChildProcess | null = null;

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
  const filePath = tmpFile.replace(/\\/g, '/');

  // Estimate duration from file size (MP3 ~96kbps = ~12KB/s)
  const estimatedMs = Math.ceil((buffer.length / 12000) * 1000) + 800;
  log.info({ bytes: buffer.length, estimatedMs }, 'Playing audio');

  const script = `
Add-Type -AssemblyName PresentationCore
$player = New-Object System.Windows.Media.MediaPlayer
$player.Open([Uri]::new('${filePath}'))
$player.Play()
Start-Sleep -Milliseconds ${estimatedMs}
$player.Stop()
$player.Close()
`;

  return new Promise<void>((resolve, reject) => {
    currentProcess = execFile('powershell', ['-NoProfile', '-Command', script], { timeout: estimatedMs + 5000 }, (err) => {
      currentProcess = null;
      try { fs.unlinkSync(tmpFile); } catch { /* ignore */ }

      if (err) {
        if ((err as NodeJS.ErrnoException).killed) {
          resolve();
          return;
        }
        log.warn({ err: err.message }, 'Playback error');
        reject(err);
      } else {
        resolve();
      }
    });
  });
}
