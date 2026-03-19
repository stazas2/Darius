import { uIOhook, UiohookKey } from 'uiohook-napi';
import { createChildLogger } from '../../infrastructure/logging/index.js';

const log = createChildLogger('hotkey');

export type HotkeyCallback = () => void;

export class HotkeyManager {
  private callback: HotkeyCallback | null = null;
  private isCtrlPressed = false;
  private isShiftPressed = false;

  register(callback: HotkeyCallback): void {
    this.callback = callback;

    uIOhook.on('keydown', (e) => {
      if (e.keycode === UiohookKey.Ctrl || e.keycode === UiohookKey.CtrlRight) {
        this.isCtrlPressed = true;
      }
      if (e.keycode === UiohookKey.Shift || e.keycode === UiohookKey.ShiftRight) {
        this.isShiftPressed = true;
      }

      // Ctrl+Shift+D (D = 0x20 / 32)
      if (e.keycode === 0x20 && this.isCtrlPressed && this.isShiftPressed) {
        log.info('Hotkey triggered: Ctrl+Shift+D');
        this.callback?.();
      }
    });

    uIOhook.on('keyup', (e) => {
      if (e.keycode === UiohookKey.Ctrl || e.keycode === UiohookKey.CtrlRight) {
        this.isCtrlPressed = false;
      }
      if (e.keycode === UiohookKey.Shift || e.keycode === UiohookKey.ShiftRight) {
        this.isShiftPressed = false;
      }
    });

    uIOhook.start();
    log.info('Global hotkey registered: Ctrl+Shift+D');
  }

  destroy(): void {
    uIOhook.stop();
    log.info('Global hotkey listener destroyed');
  }
}
