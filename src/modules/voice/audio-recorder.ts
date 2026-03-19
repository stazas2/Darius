import { createChildLogger } from '../../infrastructure/logging/index.js';
import { Readable } from 'node:stream';

const log = createChildLogger('audio-recorder');

export interface RecordingResult {
  buffer: Buffer;
  durationMs: number;
}

export async function recordAudio(maxDurationMs: number = 7000): Promise<RecordingResult> {
  const { default: Mic } = await import('node-mic');

  return new Promise<RecordingResult>((resolve, reject) => {
    const mic = new Mic({
      rate: 16000,
      channels: 1,
      bitwidth: 16,
      encoding: 'signed-integer',
      endian: 'little',
    });

    mic.start();
    const stream: Readable = mic.getAudioStream();
    const chunks: Buffer[] = [];
    const startTime = performance.now();

    stream.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });

    stream.on('error', (err: Error) => {
      log.error({ err: err.message }, 'Recording error');
      reject(err);
    });

    // Stop after max duration
    const timeout = setTimeout(() => {
      mic.stop();
    }, maxDurationMs);

    stream.on('close', () => {
      clearTimeout(timeout);
      const durationMs = Math.round(performance.now() - startTime);
      const pcmBuffer = Buffer.concat(chunks);

      // Wrap PCM in WAV header
      const wavBuffer = wrapPcmInWav(pcmBuffer, 16000, 1, 16);

      log.info({ durationMs, bytes: wavBuffer.length }, 'Recording complete');
      resolve({ buffer: wavBuffer, durationMs });
    });

    log.info({ maxDurationMs }, 'Recording started');
  });
}

function wrapPcmInWav(pcm: Buffer, sampleRate: number, channels: number, bitDepth: number): Buffer {
  const byteRate = sampleRate * channels * (bitDepth / 8);
  const blockAlign = channels * (bitDepth / 8);
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitDepth, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);

  return Buffer.concat([header, pcm]);
}
