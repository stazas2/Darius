import WebSocket from 'ws';
import { createChildLogger } from '../../infrastructure/logging/index.js';

const log = createChildLogger('stt-streaming');

export interface StreamingTranscriptEvent {
  text: string;
  isPartial: boolean;
}

export type TranscriptCallback = (event: StreamingTranscriptEvent) => void;

const MAX_RECONNECT_ATTEMPTS = 5;
const RECONNECT_BASE_DELAY_MS = 1000;

/**
 * ElevenLabs WebSocket streaming STT using scribe_v2_realtime.
 * Sends audio chunks in real-time, receives partial + committed transcripts.
 * Auto-reconnects on disconnect with exponential backoff.
 */
export class StreamingSTT {
  private ws: WebSocket | null = null;
  private apiKey: string;
  private sampleRate: number;
  private onTranscript: TranscriptCallback | null = null;
  private committedText = '';
  private resolveCommit: ((text: string) => void) | null = null;
  private keepaliveTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectAttempts = 0;
  private shouldReconnect = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(sampleRate: number = 48000) {
    const key = process.env['ELEVENLABS_API_KEY'];
    if (!key) throw new Error('ELEVENLABS_API_KEY not set');
    this.apiKey = key;
    this.sampleRate = sampleRate;
  }

  /** Whether the WebSocket is currently connected and ready */
  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  /** Connect to ElevenLabs realtime STT WebSocket */
  async connect(onTranscript?: TranscriptCallback): Promise<void> {
    this.onTranscript = onTranscript ?? null;
    this.committedText = '';
    this.shouldReconnect = true;
    this.reconnectAttempts = 0;

    return this.doConnect();
  }

  private buildUrl(): string {
    return `wss://api.elevenlabs.io/v1/speech-to-text/realtime?` +
      `model_id=scribe_v2_realtime&` +
      `audio_format=pcm_${this.sampleRate}&` +
      `language_code=ru&` +
      `commit_strategy=manual&` +
      `enable_partials=true`;
  }

  private async doConnect(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const url = this.buildUrl();

      this.ws = new WebSocket(url, {
        headers: { 'xi-api-key': this.apiKey },
      });

      this.ws.on('open', () => {
        log.info('WebSocket connected');
        this.reconnectAttempts = 0;

        this.keepaliveTimer = setInterval(() => {
          if (this.ws?.readyState === WebSocket.OPEN) {
            this.ws.ping();
          }
        }, 10000);

        resolve();
      });

      this.ws.on('message', (data) => {
        try {
          const msg = JSON.parse(data.toString());
          this.handleMessage(msg);
        } catch (err) {
          log.warn({ err: err instanceof Error ? err.message : err }, 'Failed to parse WS message');
        }
      });

      this.ws.on('error', (err) => {
        log.error({ err: err.message }, 'WebSocket error');
        // Only reject on initial connection, not reconnects
        if (this.reconnectAttempts === 0) {
          reject(err);
        }
      });

      this.ws.on('close', (code, reason) => {
        log.info({ code, reason: reason.toString() }, 'WebSocket closed');
        this.cleanupConnection();

        // Auto-reconnect if not intentionally disconnected
        if (this.shouldReconnect && code !== 4001) {
          this.scheduleReconnect();
        }
      });
    });
  }

  private scheduleReconnect(): void {
    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      log.error({ attempts: this.reconnectAttempts }, 'Max reconnect attempts reached, giving up');
      this.shouldReconnect = false;
      return;
    }

    this.reconnectAttempts++;
    const delay = RECONNECT_BASE_DELAY_MS * Math.pow(2, this.reconnectAttempts - 1);
    log.info({ attempt: this.reconnectAttempts, delayMs: delay }, 'Scheduling reconnect');

    this.reconnectTimer = setTimeout(async () => {
      try {
        await this.doConnect();
        log.info({ attempt: this.reconnectAttempts }, 'Reconnected successfully');
      } catch (err) {
        log.warn({ err: err instanceof Error ? err.message : err }, 'Reconnect failed');
        if (this.shouldReconnect) {
          this.scheduleReconnect();
        }
      }
    }, delay);
  }

  /** Send a PCM audio chunk (raw bytes, no WAV header) */
  sendAudioChunk(pcmData: Buffer): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    const msg = JSON.stringify({
      message_type: 'input_audio_chunk',
      audio_base_64: pcmData.toString('base64'),
      sample_rate: this.sampleRate,
      commit: false,
    });

    this.ws.send(msg);
  }

  /** Commit (finalize) the current audio and wait for final transcript */
  async commit(): Promise<string> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return this.committedText;
    }

    return new Promise<string>((resolve) => {
      this.resolveCommit = resolve;

      // Send a tiny silence chunk with commit=true
      const silence = Buffer.alloc(960); // 10ms of silence at 48kHz mono 16-bit
      const msg = JSON.stringify({
        message_type: 'input_audio_chunk',
        audio_base_64: silence.toString('base64'),
        sample_rate: this.sampleRate,
        commit: true,
      });
      this.ws!.send(msg);

      // Timeout: if no committed_transcript in 3s, resolve with what we have
      setTimeout(() => {
        if (this.resolveCommit) {
          this.resolveCommit(this.committedText);
          this.resolveCommit = null;
        }
      }, 3000);
    });
  }

  /** Disconnect the WebSocket (no auto-reconnect) */
  disconnect(): void {
    this.shouldReconnect = false;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.ws) {
      this.ws.close(4001, 'ContextReset');
    }

    this.cleanupConnection();
  }

  private handleMessage(msg: Record<string, unknown>): void {
    const type = msg['message_type'] as string;

    if (type === 'partial_transcript') {
      const text = (msg['text'] as string ?? '').trim();
      if (text) {
        this.onTranscript?.({ text, isPartial: true });
      }
    } else if (type === 'committed_transcript') {
      const text = (msg['text'] as string ?? '').trim();
      this.committedText = text;
      log.info({ text, textLength: text.length }, 'Committed transcript');
      this.onTranscript?.({ text, isPartial: false });

      if (this.resolveCommit) {
        this.resolveCommit(text);
        this.resolveCommit = null;
      }
    } else if (type === 'error') {
      log.error({ msg }, 'STT server error');
    }
  }

  private cleanupConnection(): void {
    if (this.keepaliveTimer) {
      clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
    this.ws = null;
  }
}
