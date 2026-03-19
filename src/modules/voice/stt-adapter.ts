import { createChildLogger } from '../../infrastructure/logging/index.js';

export interface TranscriptionResult {
  text: string;
  confidence: number;
  durationMs: number;
}

export interface SpeechToTextAdapter {
  transcribe(audioBuffer: Buffer): Promise<TranscriptionResult>;
}

export class ElevenLabsSTT implements SpeechToTextAdapter {
  private log = createChildLogger('stt-elevenlabs');
  private apiKey: string;

  constructor() {
    const key = process.env['ELEVENLABS_API_KEY'];
    if (!key) throw new Error('ELEVENLABS_API_KEY not set');
    this.apiKey = key;
  }

  async transcribe(audioBuffer: Buffer): Promise<TranscriptionResult> {
    const start = performance.now();

    const formData = new FormData();
    formData.append('file', new Blob([audioBuffer], { type: 'audio/wav' }), 'audio.wav');
    formData.append('model_id', 'scribe_v1');
    formData.append('language_code', 'ru');

    const res = await fetch('https://api.elevenlabs.io/v1/speech-to-text', {
      method: 'POST',
      headers: { 'xi-api-key': this.apiKey },
      body: formData,
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`ElevenLabs STT error ${res.status}: ${body}`);
    }

    const json = await res.json() as { text?: string; language_code?: string };
    const durationMs = Math.round(performance.now() - start);
    const text = (json.text ?? '').trim();

    this.log.info({ durationMs, textLength: text.length }, 'Transcription complete');

    return {
      text,
      confidence: text.length > 0 ? 0.9 : 0,
      durationMs,
    };
  }
}
