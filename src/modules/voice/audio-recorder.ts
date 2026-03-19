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

let activeProcess: ChildProcess | null = null;

export function cancelRecording(): void {
  if (activeProcess) {
    activeProcess.kill();
    activeProcess = null;
    log.info('Recording cancelled');
  }
}

// Check RMS volume of 16-bit PCM audio (after 44-byte WAV header)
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

// RMS threshold — below this is considered silence/noise
const SILENCE_THRESHOLD = 500;

function buildRecordScript(outputPath: string, durationSeconds: number): string {
  return `
Add-Type @"
using System;
using System.IO;
using System.Runtime.InteropServices;

public class WavRecorder {
    [DllImport("winmm.dll")]
    private static extern int waveInOpen(ref IntPtr hWaveIn, int deviceId, ref WAVEFORMATEX lpFormat, IntPtr dwCallback, IntPtr dwInstance, int dwFlags);
    [DllImport("winmm.dll")]
    private static extern int waveInPrepareHeader(IntPtr hWaveIn, ref WAVEHDR lpWaveHdr, int uSize);
    [DllImport("winmm.dll")]
    private static extern int waveInAddBuffer(IntPtr hWaveIn, ref WAVEHDR lpWaveHdr, int uSize);
    [DllImport("winmm.dll")]
    private static extern int waveInStart(IntPtr hWaveIn);
    [DllImport("winmm.dll")]
    private static extern int waveInStop(IntPtr hWaveIn);
    [DllImport("winmm.dll")]
    private static extern int waveInClose(IntPtr hWaveIn);
    [DllImport("winmm.dll")]
    private static extern int waveInUnprepareHeader(IntPtr hWaveIn, ref WAVEHDR lpWaveHdr, int uSize);

    [StructLayout(LayoutKind.Sequential)]
    private struct WAVEFORMATEX {
        public short wFormatTag;
        public short nChannels;
        public int nSamplesPerSec;
        public int nAvgBytesPerSec;
        public short nBlockAlign;
        public short wBitsPerSample;
        public short cbSize;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct WAVEHDR {
        public IntPtr lpData;
        public int dwBufferLength;
        public int dwBytesRecorded;
        public IntPtr dwUser;
        public int dwFlags;
        public int dwLoops;
        public IntPtr lpNext;
        public IntPtr reserved;
    }

    public static void Record(string path, int durationMs) {
        int sampleRate = 16000;
        int channels = 1;
        int bitsPerSample = 16;
        int bufferSize = sampleRate * channels * (bitsPerSample / 8) * (durationMs / 1000 + 1);

        var format = new WAVEFORMATEX();
        format.wFormatTag = 1;
        format.nChannels = (short)channels;
        format.nSamplesPerSec = sampleRate;
        format.nAvgBytesPerSec = sampleRate * channels * (bitsPerSample / 8);
        format.nBlockAlign = (short)(channels * (bitsPerSample / 8));
        format.wBitsPerSample = (short)bitsPerSample;
        format.cbSize = 0;

        IntPtr hWaveIn = IntPtr.Zero;
        int result = waveInOpen(ref hWaveIn, -1, ref format, IntPtr.Zero, IntPtr.Zero, 0);
        if (result != 0) throw new Exception("waveInOpen failed: " + result);

        IntPtr buffer = Marshal.AllocHGlobal(bufferSize);
        var header = new WAVEHDR();
        header.lpData = buffer;
        header.dwBufferLength = bufferSize;

        waveInPrepareHeader(hWaveIn, ref header, Marshal.SizeOf(header));
        waveInAddBuffer(hWaveIn, ref header, Marshal.SizeOf(header));
        waveInStart(hWaveIn);

        System.Threading.Thread.Sleep(durationMs);

        waveInStop(hWaveIn);
        waveInUnprepareHeader(hWaveIn, ref header, Marshal.SizeOf(header));
        waveInClose(hWaveIn);

        int recorded = header.dwBytesRecorded;
        byte[] data = new byte[recorded];
        Marshal.Copy(buffer, data, 0, recorded);
        Marshal.FreeHGlobal(buffer);

        using (var fs = new FileStream(path, FileMode.Create)) {
            using (var bw = new BinaryWriter(fs)) {
                bw.Write(System.Text.Encoding.ASCII.GetBytes("RIFF"));
                bw.Write(36 + recorded);
                bw.Write(System.Text.Encoding.ASCII.GetBytes("WAVE"));
                bw.Write(System.Text.Encoding.ASCII.GetBytes("fmt "));
                bw.Write(16);
                bw.Write((short)1);
                bw.Write((short)channels);
                bw.Write(sampleRate);
                bw.Write(sampleRate * channels * (bitsPerSample / 8));
                bw.Write((short)(channels * (bitsPerSample / 8)));
                bw.Write((short)bitsPerSample);
                bw.Write(System.Text.Encoding.ASCII.GetBytes("data"));
                bw.Write(recorded);
                bw.Write(data);
            }
        }
    }
}
"@
[WavRecorder]::Record("${outputPath.replace(/\\/g, '\\\\')}", ${durationSeconds * 1000})
`;
}

export async function recordAudio(maxDurationMs: number = 7000): Promise<RecordingResult> {
  const tmpFile = path.join(os.tmpdir(), `darius-rec-${Date.now()}.wav`);
  const durationSec = Math.ceil(maxDurationMs / 1000);
  const script = buildRecordScript(tmpFile, durationSec);

  const startTime = performance.now();
  log.info({ maxDurationMs }, 'Recording started');

  return new Promise<RecordingResult>((resolve, reject) => {
    activeProcess = execFile('powershell', ['-NoProfile', '-Command', script], { timeout: maxDurationMs + 5000 }, (err) => {
      activeProcess = null;
      const durationMs = Math.round(performance.now() - startTime);

      if (err) {
        try { fs.unlinkSync(tmpFile); } catch { /* ignore */ }
        // Killed process = cancelled, not an error
        if ((err as NodeJS.ErrnoException).killed || err.message.includes('killed')) {
          resolve({ buffer: Buffer.alloc(0), durationMs, isSilent: true });
          return;
        }
        log.error({ err: err.message }, 'Recording failed');
        reject(err);
        return;
      }

      try {
        const buffer = fs.readFileSync(tmpFile);
        fs.unlinkSync(tmpFile);

        const rms = computeRms(buffer);
        const isSilent = rms < SILENCE_THRESHOLD;
        log.info({ durationMs, bytes: buffer.length, rms: Math.round(rms), isSilent }, 'Recording complete');

        resolve({ buffer, durationMs, isSilent });
      } catch (readErr) {
        log.error({ err: readErr instanceof Error ? readErr.message : readErr }, 'Failed to read recording');
        reject(readErr);
      }
    });
  });
}
