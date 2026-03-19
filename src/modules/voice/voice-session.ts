import { createChildLogger } from '../../infrastructure/logging/index.js';
import { recordAudio } from './audio-recorder.js';
import { playAudioBuffer, stopPlayback } from './audio-player.js';
import type { SpeechToTextAdapter } from './stt-adapter.js';
import type { TextToSpeechAdapter } from './tts-adapter.js';
import { CommandRouter } from '../commands/index.js';
import { CommandHandler } from '../commands/handler.js';

export type VoiceState = 'idle' | 'listening' | 'transcribing' | 'processing' | 'speaking';
export type VoiceStateListener = (state: VoiceState) => void;

const log = createChildLogger('voice-session');

export class VoiceSessionManager {
  private state: VoiceState = 'idle';
  private stateListeners: VoiceStateListener[] = [];
  private router = new CommandRouter();

  constructor(
    private stt: SpeechToTextAdapter,
    private tts: TextToSpeechAdapter,
    private handler: CommandHandler,
  ) {}

  getState(): VoiceState {
    return this.state;
  }

  onStateChange(listener: VoiceStateListener): void {
    this.stateListeners.push(listener);
  }

  private setState(state: VoiceState): void {
    this.state = state;
    for (const listener of this.stateListeners) {
      listener(state);
    }
  }

  async activate(): Promise<void> {
    if (this.state !== 'idle') {
      log.warn({ state: this.state }, 'Voice session already active');
      return;
    }

    try {
      // 1. Stop any current playback
      stopPlayback();

      // 2. Record
      this.setState('listening');
      log.info('Listening...');
      const recording = await recordAudio(7000);

      if (recording.buffer.length < 1000) {
        log.warn('Recording too short, ignoring');
        this.setState('idle');
        return;
      }

      // 3. Transcribe
      this.setState('transcribing');
      const transcription = await this.stt.transcribe(recording.buffer);
      log.info({ text: transcription.text }, 'Transcribed');

      if (!transcription.text || transcription.text.length < 2) {
        log.warn('Empty transcription, ignoring');
        this.setState('idle');
        return;
      }

      // 4. Route and execute
      this.setState('processing');
      const intent = this.router.route(transcription.text);
      log.info({ intent: intent.type }, 'Intent resolved');

      // Handle stop command
      if (intent.type === 'stop') {
        stopPlayback();
        this.setState('idle');
        return;
      }

      const result = await this.handler.handle(intent);

      // 5. Speak response
      const speechText = result.speechText ?? result.text;
      if (speechText && speechText.length < 500) {
        this.setState('speaking');
        try {
          const audio = await this.tts.speak(speechText);
          await playAudioBuffer(audio);
        } catch (err) {
          log.warn({ err: err instanceof Error ? err.message : err }, 'TTS playback failed');
        }
      }

      // 6. Console output (always)
      console.log(`\n> ${transcription.text}`);
      console.log(result.text);
    } catch (err) {
      log.error({ err: err instanceof Error ? err.message : err }, 'Voice session error');
    } finally {
      this.setState('idle');
    }
  }
}
