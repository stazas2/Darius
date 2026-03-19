import { createChildLogger } from '../../infrastructure/logging/index.js';
import { recordAudio, cancelRecording } from './audio-recorder.js';
import { playAudioBuffer, stopPlayback } from './audio-player.js';
import type { SpeechToTextAdapter } from './stt-adapter.js';
import type { TextToSpeechAdapter } from './tts-adapter.js';
import { CommandRouter } from '../commands/index.js';
import { CommandHandler } from '../commands/handler.js';
import { toSpeechText } from './speech-text.js';
import { playBeep } from './audio-feedback.js';

export type VoiceState = 'off' | 'idle' | 'listening' | 'transcribing' | 'processing' | 'speaking';
export type VoiceStateListener = (state: VoiceState) => void;

const WAKE_WORDS = ['дариус', 'дариуc', 'darius', 'дарис', 'дариюс', 'дарус', 'даrius'];

const log = createChildLogger('voice-session');

export class VoiceSessionManager {
  private state: VoiceState = 'off';
  private stateListeners: VoiceStateListener[] = [];
  private router = new CommandRouter();
  private active = false;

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

  toggle(): void {
    if (this.active) {
      this.deactivate();
    } else {
      this.activate();
    }
  }

  activate(): void {
    if (this.active) return;
    this.active = true;
    this.setState('idle');
    log.info('Voice session activated');
    console.log('Голосовой режим включён. Скажите "Дариус" для команды.');
    void this.listenLoop();
  }

  deactivate(): void {
    this.active = false;
    cancelRecording();
    stopPlayback();
    this.setState('off');
    log.info('Voice session deactivated');
    console.log('Голосовой режим выключен.');
  }

  private async listenLoop(): Promise<void> {
    while (this.active) {
      try {
        // 1. Listen for a chunk
        this.setState('listening');
        const recording = await recordAudio(5000);

        if (!this.active) break;

        // Skip silent recordings — don't waste API calls
        if (recording.isSilent || recording.buffer.length < 500) {
          this.setState('idle');
          continue;
        }

        // 2. Transcribe
        this.setState('transcribing');
        const transcription = await this.stt.transcribe(recording.buffer);

        if (!this.active) break;
        if (!transcription.text || transcription.text.length < 2) {
          this.setState('idle');
          continue;
        }

        // Normalize Unicode (NFC) and strip non-essential chars for reliable matching
        const rawText = transcription.text.trim();
        const text = rawText.toLowerCase().normalize('NFC');
        const textClean = text.replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
        log.info({ text: rawText, textClean, charCodes: [...textClean.slice(0, 15)].map(c => c.charCodeAt(0).toString(16)) }, 'Heard');

        // 3. Check for wake word (try both original and cleaned text)
        let matchedWakeWord: string | null = null;
        let matchText = textClean;
        for (const ww of WAKE_WORDS) {
          const wwClean = ww.normalize('NFC');
          if (textClean.includes(wwClean)) {
            matchedWakeWord = wwClean;
            break;
          }
          if (text.includes(wwClean)) {
            matchedWakeWord = wwClean;
            matchText = text;
            break;
          }
        }

        // Also try regex for fuzzy match: дар[иіь]?[уюy][сcз]  ("и" optional — STT often drops it)
        if (!matchedWakeWord) {
          const fuzzy = /дар[иіь]?[уюy][сcз]/;
          const m = textClean.match(fuzzy) ?? text.match(fuzzy);
          if (m) {
            matchedWakeWord = m[0];
            matchText = m.input ?? textClean;
          }
        }

        if (!matchedWakeWord) {
          log.debug({ textClean }, 'No wake word found');
          this.setState('idle');
          continue;
        }

        log.info({ matchedWakeWord }, 'Wake word detected');
        playBeep();

        // 4. Extract command after wake word
        let commandText = matchText;
        const wakeIdx = commandText.indexOf(matchedWakeWord);
        if (wakeIdx !== -1) {
          commandText = commandText.slice(wakeIdx + matchedWakeWord.length).replace(/^[,.\s]+/, '').trim();
        }

        // If only wake word said, record command separately
        if (commandText.length < 2) {
          console.log('Слушаю команду...');
          this.setState('listening');
          const cmdRecording = await recordAudio(7000);

          if (!this.active) break;
          if (cmdRecording.isSilent) {
            this.setState('idle');
            continue;
          }

          this.setState('transcribing');
          const cmdTranscription = await this.stt.transcribe(cmdRecording.buffer);
          commandText = cmdTranscription.text?.trim() ?? '';

          if (commandText.length < 2) {
            log.warn('Empty command after wake word');
            this.setState('idle');
            continue;
          }
        }

        // 5. Route and execute
        this.setState('processing');
        console.log(`> ${commandText}`);
        const intent = this.router.route(commandText);
        log.info({ intent: intent.type, entities: intent.entities }, 'Intent resolved');

        if (intent.type === 'stop') {
          this.deactivate();
          return;
        }

        const result = await this.handler.handle(intent);
        console.log(result.text);

        // 6. Speak response
        const speechText = toSpeechText(result.speechText ?? result.text);
        if (speechText && speechText.length < 500) {
          this.setState('speaking');
          try {
            const audio = await this.tts.speak(speechText);
            if (this.active) {
              await playAudioBuffer(audio);
              // Pause after TTS to avoid self-capture (mic picking up speaker)
              await new Promise((r) => setTimeout(r, 800));
            }
          } catch (err) {
            log.warn({ err: err instanceof Error ? err.message : err }, 'TTS playback failed');
          }
        }

        this.setState('idle');
      } catch (err) {
        log.error({ err: err instanceof Error ? err.message : err }, 'Listen loop error');
        await new Promise((r) => setTimeout(r, 1000));
        if (this.active) this.setState('idle');
      }
    }
  }
}
