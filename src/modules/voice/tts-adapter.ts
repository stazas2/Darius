import { createChildLogger } from '../../infrastructure/logging/index.js';
import { Readable } from 'node:stream';

export interface TextToSpeechAdapter {
  speak(text: string): Promise<Buffer>;
}

export class ElevenLabsTTS implements TextToSpeechAdapter {
  private log = createChildLogger('tts-elevenlabs');
  private apiKey: string;
  private voiceId: string;

  constructor(voiceId?: string) {
    const key = process.env['ELEVENLABS_API_KEY'];
    if (!key) throw new Error('ELEVENLABS_API_KEY not set');
    this.apiKey = key;
    this.voiceId = voiceId ?? 'pNInz6obpgDQGcFmaJgB'; // Default: Adam
  }

  async speak(text: string): Promise<Buffer> {
    const start = performance.now();

    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${this.voiceId}`,
      {
        method: 'POST',
        headers: {
          'xi-api-key': this.apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text,
          model_id: 'eleven_multilingual_v2',
          voice_settings: { stability: 0.5, similarity_boost: 0.75 },
        }),
      },
    );

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`ElevenLabs TTS error ${res.status}: ${body}`);
    }

    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const durationMs = Math.round(performance.now() - start);

    this.log.info({ durationMs, bytes: buffer.length }, 'TTS complete');
    return buffer;
  }
}

export class EdgeTTS implements TextToSpeechAdapter {
  private log = createChildLogger('tts-edge');
  private voice: string;

  constructor(voice?: string) {
    this.voice = voice ?? 'ru-RU-DmitryNeural';
  }

  async speak(text: string): Promise<Buffer> {
    const start = performance.now();

    // Dynamic import since edge-tts-node is ESM
    const { EdgeTTS: EdgeTTSClient } = await import('edge-tts-node');
    const client = new EdgeTTSClient();
    await client.setMetadata(this.voice, 'audio-24khz-96kbitrate-mono-mp3');

    const chunks: Buffer[] = [];

    const readable = client.toStream(text) as Readable;
    for await (const chunk of readable) {
      if (Buffer.isBuffer(chunk)) {
        chunks.push(chunk);
      } else {
        chunks.push(Buffer.from(chunk));
      }
    }

    const buffer = Buffer.concat(chunks);
    const durationMs = Math.round(performance.now() - start);

    this.log.info({ durationMs, bytes: buffer.length, voice: this.voice }, 'Edge TTS complete');
    return buffer;
  }
}

export class FallbackTTS implements TextToSpeechAdapter {
  private log = createChildLogger('tts-fallback');
  private primary: TextToSpeechAdapter;
  private fallback: TextToSpeechAdapter;

  constructor(primary: TextToSpeechAdapter, fallback: TextToSpeechAdapter) {
    this.primary = primary;
    this.fallback = fallback;
  }

  async speak(text: string): Promise<Buffer> {
    try {
      return await this.primary.speak(text);
    } catch (err) {
      this.log.warn({ err: err instanceof Error ? err.message : err }, 'Primary TTS failed, using fallback');
      return await this.fallback.speak(text);
    }
  }
}
