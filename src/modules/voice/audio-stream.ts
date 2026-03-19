import { spawn, type ChildProcess } from 'node:child_process';
import { createChildLogger } from '../../infrastructure/logging/index.js';

const log = createChildLogger('audio-stream');

export type AudioChunkCallback = (pcmChunk: Buffer) => void;

/**
 * Streams raw PCM audio from the microphone via PowerShell.
 * Uses winmm.dll to capture audio and writes raw PCM bytes to stdout.
 * 100ms chunks, 16kHz mono 16-bit.
 */
export class AudioStream {
  private proc: ChildProcess | null = null;
  private onChunk: AudioChunkCallback | null = null;

  /**
   * Start streaming audio. Calls onChunk with ~100ms PCM buffers.
   */
  /** Start streaming. Calls onChunk with ~100ms PCM buffers at 48kHz mono 16-bit. */
  start(onChunk: AudioChunkCallback): void {
    this.onChunk = onChunk;

    const script = buildStreamScript();
    this.proc = spawn('powershell', ['-NoProfile', '-Command', script], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    this.proc.stdout?.on('data', (data: Buffer) => {
      this.onChunk?.(data);
    });

    this.proc.stderr?.on('data', (data: Buffer) => {
      const msg = data.toString().trim();
      if (msg) log.debug({ msg }, 'PowerShell stderr');
    });

    this.proc.on('error', (err) => {
      log.error({ err: err.message }, 'Audio stream process error');
    });

    this.proc.on('close', (code) => {
      log.info({ code }, 'Audio stream stopped');
      this.proc = null;
    });

    log.info('Audio stream started (48kHz mono PCM)');
  }

  /** Stop streaming */
  stop(): void {
    if (this.proc) {
      this.proc.kill();
      this.proc = null;
      this.onChunk = null;
      log.info('Audio stream stopped');
    }
  }

  isActive(): boolean {
    return this.proc !== null && !this.proc.killed;
  }
}

/**
 * PowerShell script that captures audio and streams raw PCM to stdout.
 * Uses double-buffering with winmm.dll for continuous capture.
 */
function buildStreamScript(): string {
  return `
[Console]::OutputEncoding = [System.Text.Encoding]::Default
$stdout = [Console]::OpenStandardOutput()

Add-Type @"
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

public class AudioStreamer {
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

    public static void Stream(Stream outStream) {
        int sr = 48000, ch = 1, bps = 16;
        int chunkBytes = sr * ch * (bps/8) / 10; // 100ms = 3200 bytes
        var fmt = new WAVEFORMATEX { wFormatTag=1, nChannels=(short)ch, nSamplesPerSec=sr, nAvgBytesPerSec=sr*ch*(bps/8), nBlockAlign=(short)(ch*(bps/8)), wBitsPerSample=(short)bps, cbSize=0 };
        IntPtr hIn = IntPtr.Zero;
        if (waveInOpen(ref hIn, -1, ref fmt, IntPtr.Zero, IntPtr.Zero, 0) != 0) throw new Exception("waveInOpen failed");

        // Double buffer
        IntPtr buf1 = Marshal.AllocHGlobal(chunkBytes);
        IntPtr buf2 = Marshal.AllocHGlobal(chunkBytes);
        var hdr1 = new WAVEHDR { lpData=buf1, dwBufferLength=chunkBytes };
        var hdr2 = new WAVEHDR { lpData=buf2, dwBufferLength=chunkBytes };

        waveInPrepareHeader(hIn, ref hdr1, Marshal.SizeOf(hdr1));
        waveInPrepareHeader(hIn, ref hdr2, Marshal.SizeOf(hdr2));
        waveInAddBuffer(hIn, ref hdr1, Marshal.SizeOf(hdr1));
        waveInAddBuffer(hIn, ref hdr2, Marshal.SizeOf(hdr2));
        waveInStart(hIn);

        byte[] data = new byte[chunkBytes];
        try {
            while (true) {
                // Check hdr1
                if ((hdr1.dwFlags & 1) != 0) { // WHDR_DONE
                    Marshal.Copy(buf1, data, 0, hdr1.dwBytesRecorded);
                    outStream.Write(data, 0, hdr1.dwBytesRecorded);
                    outStream.Flush();
                    hdr1.dwFlags = 0; hdr1.dwBytesRecorded = 0;
                    waveInAddBuffer(hIn, ref hdr1, Marshal.SizeOf(hdr1));
                }
                if ((hdr2.dwFlags & 1) != 0) {
                    Marshal.Copy(buf2, data, 0, hdr2.dwBytesRecorded);
                    outStream.Write(data, 0, hdr2.dwBytesRecorded);
                    outStream.Flush();
                    hdr2.dwFlags = 0; hdr2.dwBytesRecorded = 0;
                    waveInAddBuffer(hIn, ref hdr2, Marshal.SizeOf(hdr2));
                }
                Thread.Sleep(20);
            }
        } catch {}
        waveInStop(hIn);
        waveInUnprepareHeader(hIn, ref hdr1, Marshal.SizeOf(hdr1));
        waveInUnprepareHeader(hIn, ref hdr2, Marshal.SizeOf(hdr2));
        waveInClose(hIn);
        Marshal.FreeHGlobal(buf1);
        Marshal.FreeHGlobal(buf2);
    }
}
"@
[AudioStreamer]::Stream($stdout)
`;
}
