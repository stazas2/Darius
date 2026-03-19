import { execFile, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createChildLogger } from '../../infrastructure/logging/index.js';

const log = createChildLogger('audio-recorder');

export interface RecordingResult {
  buffer: Buffer;
  durationMs: number;
  isSilent: boolean;
}

export interface RecordingHandle {
  /** Signal to stop recording, returns the recorded audio */
  stop(): Promise<RecordingResult>;
  /** Cancel recording, discard audio */
  cancel(): void;
}

let activeProcess: ChildProcess | null = null;

export function cancelRecording(): void {
  if (activeProcess) {
    activeProcess.kill();
    activeProcess = null;
    log.info('Recording cancelled');
  }
}

function computeRms(wavBuffer: Buffer): number {
  const pcm = wavBuffer.subarray(44);
  if (pcm.length < 2) return 0;
  let sumSq = 0;
  const samples = pcm.length / 2;
  for (let i = 0; i < pcm.length - 1; i += 2) {
    const sample = pcm.readInt16LE(i);
    sumSq += sample * sample;
  }
  return Math.sqrt(sumSq / samples);
}

const SILENCE_THRESHOLD = 500;

function buildRecordScript(outputPath: string, stopFilePath: string, maxDurationMs: number): string {
  const outEsc = outputPath.replace(/\\/g, '\\\\');
  const stopEsc = stopFilePath.replace(/\\/g, '\\\\');
  return `
Add-Type @"
using System;
using System.IO;
using System.Runtime.InteropServices;

public class WavRecorder {
    [DllImport("winmm.dll")] private static extern int waveInOpen(ref IntPtr h, int id, ref WAVEFORMATEX f, IntPtr cb, IntPtr inst, int flags);
    [DllImport("winmm.dll")] private static extern int waveInPrepareHeader(IntPtr h, ref WAVEHDR hdr, int sz);
    [DllImport("winmm.dll")] private static extern int waveInAddBuffer(IntPtr h, ref WAVEHDR hdr, int sz);
    [DllImport("winmm.dll")] private static extern int waveInStart(IntPtr h);
    [DllImport("winmm.dll")] private static extern int waveInStop(IntPtr h);
    [DllImport("winmm.dll")] private static extern int waveInClose(IntPtr h);
    [DllImport("winmm.dll")] private static extern int waveInUnprepareHeader(IntPtr h, ref WAVEHDR hdr, int sz);

    [StructLayout(LayoutKind.Sequential)]
    private struct WAVEFORMATEX { public short wFormatTag; public short nChannels; public int nSamplesPerSec; public int nAvgBytesPerSec; public short nBlockAlign; public short wBitsPerSample; public short cbSize; }
    [StructLayout(LayoutKind.Sequential)]
    private struct WAVEHDR { public IntPtr lpData; public int dwBufferLength; public int dwBytesRecorded; public IntPtr dwUser; public int dwFlags; public int dwLoops; public IntPtr lpNext; public IntPtr reserved; }

    public static void Record(string path, string stopFile, int maxMs) {
        int sr = 48000, ch = 1, bps = 16;
        int bufSz = sr * ch * (bps/8) * (maxMs/1000 + 2);
        var fmt = new WAVEFORMATEX { wFormatTag=1, nChannels=(short)ch, nSamplesPerSec=sr, nAvgBytesPerSec=sr*ch*(bps/8), nBlockAlign=(short)(ch*(bps/8)), wBitsPerSample=(short)bps, cbSize=0 };
        IntPtr hIn = IntPtr.Zero;
        if (waveInOpen(ref hIn, -1, ref fmt, IntPtr.Zero, IntPtr.Zero, 0) != 0) throw new Exception("waveInOpen failed");
        IntPtr buf = Marshal.AllocHGlobal(bufSz);
        var hdr = new WAVEHDR { lpData=buf, dwBufferLength=bufSz };
        waveInPrepareHeader(hIn, ref hdr, Marshal.SizeOf(hdr));
        waveInAddBuffer(hIn, ref hdr, Marshal.SizeOf(hdr));
        waveInStart(hIn);
        int elapsed = 0;
        while (elapsed < maxMs) { System.Threading.Thread.Sleep(50); elapsed += 50; if (File.Exists(stopFile)) break; }
        waveInStop(hIn); waveInUnprepareHeader(hIn, ref hdr, Marshal.SizeOf(hdr)); waveInClose(hIn);
        int rec = hdr.dwBytesRecorded; byte[] data = new byte[rec]; Marshal.Copy(buf, data, 0, rec); Marshal.FreeHGlobal(buf);
        using (var fs = new FileStream(path, FileMode.Create)) using (var bw = new BinaryWriter(fs)) {
            bw.Write(System.Text.Encoding.ASCII.GetBytes("RIFF")); bw.Write(36+rec);
            bw.Write(System.Text.Encoding.ASCII.GetBytes("WAVE")); bw.Write(System.Text.Encoding.ASCII.GetBytes("fmt ")); bw.Write(16);
            bw.Write((short)1); bw.Write((short)ch); bw.Write(sr); bw.Write(sr*ch*(bps/8)); bw.Write((short)(ch*(bps/8))); bw.Write((short)bps);
            bw.Write(System.Text.Encoding.ASCII.GetBytes("data")); bw.Write(rec); bw.Write(data);
        }
    }
}
"@
[WavRecorder]::Record("${outEsc}", "${stopEsc}", ${maxDurationMs})
`;
}

function readAndCleanup(tmpFile: string, startTime: number): RecordingResult {
  const durationMs = Math.round(performance.now() - startTime);
  const buffer = fs.readFileSync(tmpFile);
  fs.unlinkSync(tmpFile);
  const rms = computeRms(buffer);
  const isSilent = rms < SILENCE_THRESHOLD;
  log.info({ durationMs, bytes: buffer.length, rms: Math.round(rms), isSilent }, 'Recording complete');
  return { buffer, durationMs, isSilent };
}

/**
 * Push-to-talk: start recording, return handle to stop later.
 * Recording runs until handle.stop() is called or maxDuration reached.
 */
export function startRecording(maxDurationMs: number = 30000): RecordingHandle {
  const tmpFile = path.join(os.tmpdir(), `darius-rec-${Date.now()}.wav`);
  const stopFile = path.join(os.tmpdir(), `darius-stop-${Date.now()}`);
  const script = buildRecordScript(tmpFile, stopFile, maxDurationMs);
  const startTime = performance.now();

  log.info({ maxDurationMs, mode: 'hold' }, 'Recording started (push-to-talk)');

  let resolved = false;
  let resolveFn: (r: RecordingResult) => void;
  let rejectFn: (e: Error) => void;
  const promise = new Promise<RecordingResult>((res, rej) => { resolveFn = res; rejectFn = rej; });

  const proc = execFile('powershell', ['-NoProfile', '-Command', script], { timeout: maxDurationMs + 5000 }, (err) => {
    activeProcess = null;
    if (resolved) return;
    resolved = true;
    try { fs.unlinkSync(stopFile); } catch { /* ignore */ }

    if (err) {
      try { fs.unlinkSync(tmpFile); } catch { /* ignore */ }
      if ((err as NodeJS.ErrnoException).killed || err.message.includes('killed')) {
        resolveFn({ buffer: Buffer.alloc(0), durationMs: Math.round(performance.now() - startTime), isSilent: true });
      } else {
        rejectFn(err as Error);
      }
      return;
    }

    try {
      resolveFn(readAndCleanup(tmpFile, startTime));
    } catch (e) {
      rejectFn(e instanceof Error ? e : new Error(String(e)));
    }
  });

  activeProcess = proc;

  return {
    async stop() {
      // Create stop file → C# loop detects it and exits gracefully
      try { fs.writeFileSync(stopFile, ''); } catch { /* ignore */ }
      log.info('Stop signal sent');
      return promise;
    },
    cancel() {
      resolved = true;
      if (proc && !proc.killed) proc.kill();
      try { fs.unlinkSync(stopFile); } catch { /* ignore */ }
      try { fs.unlinkSync(tmpFile); } catch { /* ignore */ }
    },
  };
}

/**
 * Fixed-duration recording (for continuous/wake-word mode).
 * Records for exactly maxDurationMs then returns.
 */
export async function recordAudio(maxDurationMs: number = 5000): Promise<RecordingResult> {
  const tmpFile = path.join(os.tmpdir(), `darius-rec-${Date.now()}.wav`);
  const stopFile = path.join(os.tmpdir(), `darius-stop-${Date.now()}-never`); // won't be created
  const script = buildRecordScript(tmpFile, stopFile, maxDurationMs);
  const startTime = performance.now();

  log.info({ maxDurationMs, mode: 'fixed' }, 'Recording started');

  return new Promise<RecordingResult>((resolve, reject) => {
    activeProcess = execFile('powershell', ['-NoProfile', '-Command', script], { timeout: maxDurationMs + 5000 }, (err) => {
      activeProcess = null;

      if (err) {
        try { fs.unlinkSync(tmpFile); } catch { /* ignore */ }
        if ((err as NodeJS.ErrnoException).killed || err.message.includes('killed')) {
          resolve({ buffer: Buffer.alloc(0), durationMs: Math.round(performance.now() - startTime), isSilent: true });
        } else {
          reject(err);
        }
        return;
      }

      try {
        resolve(readAndCleanup(tmpFile, startTime));
      } catch (e) {
        reject(e);
      }
    });
  });
}
