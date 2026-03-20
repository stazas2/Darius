import { createChildLogger } from '../../infrastructure/logging/index.js';
import { recordAudio, startRecording, cancelRecording, type RecordingHandle } from './audio-recorder.js';
import { playAudioBuffer, stopPlayback } from './audio-player.js';
import type { SpeechToTextAdapter } from './stt-adapter.js';
import type { TextToSpeechAdapter } from './tts-adapter.js';
import { CommandRouter } from '../commands/index.js';
import { CommandHandler } from '../commands/handler.js';
import { toSpeechText } from './speech-text.js';
import { playBeep } from './audio-feedback.js';

export type VoiceState = 'off' | 'idle' | 'listening' | 'transcribing' | 'processing' | 'speaking';
export type VoiceMode = 'hold' | 'continuous';
export type VoiceStateListener = (state: VoiceState) => void;
export type PartialTranscriptListener = (text: string) => void;

const WAKE_WORDS = ['дариус', 'дариуc', 'darius', 'дарис', 'дариюс', 'дарус', 'даrius'];
const WAKE_REGEX = /дар[иіь]?[уюy][сcз]/;

const log = createChildLogger('voice-session');

export class VoiceSessionManager {
  private state: VoiceState = 'off';
  private stateListeners: VoiceStateListener[] = [];
  private partialListeners: PartialTranscriptListener[] = [];
  private router = new CommandRouter();
  private active = false;
  private mode: VoiceMode;

  // Hold mode: WAV recording + REST STT
  private currentRecording: RecordingHandle | null = null;
  private holdActive = false;

  constructor(
    private stt: SpeechToTextAdapter,
    private tts: TextToSpeechAdapter,
    private handler: CommandHandler,
    mode: VoiceMode = 'hold',
  ) {
    this.mode = mode;
  }

  getState(): VoiceState { return this.state; }
  getMode(): VoiceMode { return this.mode; }

  setMode(mode: VoiceMode): void {
    this.mode = mode;
    log.info({ mode }, 'Voice mode changed');
  }

  onStateChange(listener: VoiceStateListener): void {
    this.stateListeners.push(listener);
  }

  /** Listen for partial transcription updates (real-time text as you speak) */
  onPartialTranscript(listener: PartialTranscriptListener): void {
    this.partialListeners.push(listener);
  }

  private setState(state: VoiceState): void {
    this.state = state;
    for (const listener of this.stateListeners) listener(state);
  }

  private emitPartial(text: string): void {
    for (const listener of this.partialListeners) listener(text);
  }

  // ── Hold mode: streaming STT ──

  onHotkeyPress(): void {
    if (this.mode === 'hold') {
      this.startHoldRecording();
    } else {
      this.toggle();
    }
  }

  onHotkeyRelease(): void {
    if (this.mode === 'hold') {
      void this.stopHoldRecording();
    }
  }

  private startHoldRecording(): void {
    if (this.holdActive || this.state === 'processing' || this.state === 'speaking') return;

    this.holdActive = true;
    this.active = true;
    this.setState('listening');
    log.info('Hold recording started');
    this.currentRecording = startRecording(30000);
  }

  private async stopHoldRecording(): Promise<void> {
    if (!this.holdActive) return;
    this.holdActive = false;

    const handle = this.currentRecording;
    this.currentRecording = null;

    if (!handle) {
      this.setState('off');
      this.active = false;
      return;
    }

    try {
      const recording = await handle.stop();

      if (recording.isSilent || recording.buffer.length < 500) {
        log.info('Hold recording was silent');
        this.setState('off');
        this.active = false;
        return;
      }

      this.setState('transcribing');
      const transcription = await this.stt.transcribe(recording.buffer);
      const text = transcription.text?.trim();

      if (!text || text.length < 2) {
        log.info('Empty transcription from hold recording');
        this.setState('off');
        this.active = false;
        return;
      }

      log.info({ text }, 'Hold transcription');
      await this.processCommand(text);
    } catch (err) {
      log.error({ err: err instanceof Error ? err.message : err }, 'Hold recording error');
    }

    this.setState('off');
    this.active = false;
  }

  // ── Continuous mode: wake-word loop ──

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
    log.info('Voice session activated (continuous)');
    console.log('Голосовой режим включён. Скажите "Дариус" для команды.');
    void this.listenLoop();
  }

  deactivate(): void {
    this.active = false;
    this.holdActive = false;
    if (this.currentRecording) {
      this.currentRecording.cancel();
      this.currentRecording = null;
    }
    cancelRecording();
    stopPlayback();
    this.setState('off');
    log.info('Voice session deactivated');
    console.log('Голосовой режим выключен.');
  }

  private async listenLoop(): Promise<void> {
    while (this.active) {
      try {
        this.setState('listening');
        const recording = await recordAudio(5000);

        if (!this.active) break;
        if (recording.isSilent || recording.buffer.length < 500) {
          this.setState('idle');
          continue;
        }

        this.setState('transcribing');
        const transcription = await this.stt.transcribe(recording.buffer);

        if (!this.active) break;
        if (!transcription.text || transcription.text.length < 2) {
          this.setState('idle');
          continue;
        }

        const rawText = transcription.text.trim();
        const text = rawText.toLowerCase().normalize('NFC');
        const textClean = text.replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
        log.info({ text: rawText, textClean }, 'Heard');

        const wakeMatch = this.findWakeWord(text, textClean);
        if (!wakeMatch) {
          this.setState('idle');
          continue;
        }

        log.info({ matched: wakeMatch.word }, 'Wake word detected');
        playBeep();

        let commandText = wakeMatch.text;
        const idx = commandText.indexOf(wakeMatch.word);
        if (idx !== -1) {
          commandText = commandText.slice(idx + wakeMatch.word.length).replace(/^[,.\s]+/, '').trim();
        }

        if (commandText.length < 2) {
          console.log('Слушаю команду...');
          this.setState('listening');
          const cmdRec = await recordAudio(7000);
          if (!this.active) break;
          if (cmdRec.isSilent) { this.setState('idle'); continue; }

          this.setState('transcribing');
          const cmdTx = await this.stt.transcribe(cmdRec.buffer);
          commandText = cmdTx.text?.trim() ?? '';
          if (commandText.length < 2) { this.setState('idle'); continue; }
        }

        await this.processCommand(commandText);
        this.setState('idle');
      } catch (err) {
        log.error({ err: err instanceof Error ? err.message : err }, 'Listen loop error');
        await new Promise((r) => setTimeout(r, 1000));
        if (this.active) this.setState('idle');
      }
    }
  }

  // ── Shared ──

  private async processCommand(commandText: string): Promise<void> {
    this.setState('processing');
    console.log(`> ${commandText}`);

    const intent = this.router.route(commandText);
    log.info({ intent: intent.type, entities: intent.entities }, 'Intent resolved');

    if (intent.type === 'unknown' && /переключ|режим|mode/i.test(commandText)) {
      const newMode = this.mode === 'hold' ? 'continuous' : 'hold';
      this.setMode(newMode);
      const modeText = newMode === 'hold' ? 'Режим зажатия клавиши' : 'Режим постоянного прослушивания';
      console.log(modeText);
      await this.speak(modeText);
      return;
    }

    if (intent.type === 'stop') {
      this.deactivate();
      return;
    }

    const result = await this.handler.handle(intent);
    console.log(result.text);

    await this.speak(result.speechText ?? result.text);
  }

  private async speak(text: string): Promise<void> {
    const speechText = toSpeechText(text);
    if (!speechText || speechText.length >= 500) return;

    this.setState('speaking');
    try {
      const audio = await this.tts.speak(speechText);
      await playAudioBuffer(audio);
      await new Promise((r) => setTimeout(r, 600));
    } catch (err) {
      log.warn({ err: err instanceof Error ? err.message : err }, 'TTS playback failed');
    }
  }

  private findWakeWord(text: string, textClean: string): { word: string; text: string } | null {
    for (const ww of WAKE_WORDS) {
      const wwNorm = ww.normalize('NFC');
      if (textClean.includes(wwNorm)) return { word: wwNorm, text: textClean };
      if (text.includes(wwNorm)) return { word: wwNorm, text };
    }
    const m = textClean.match(WAKE_REGEX) ?? text.match(WAKE_REGEX);
    if (m) return { word: m[0], text: m.input ?? textClean };
    return null;
  }
}
