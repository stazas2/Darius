import { exec } from 'node:child_process';

/**
 * Play a short beep to indicate wake word detected.
 * Uses PowerShell [Console]::Beep — zero dependencies.
 */
export function playBeep(frequencyHz: number = 800, durationMs: number = 150): void {
  exec(`powershell -NoProfile -Command "[Console]::Beep(${frequencyHz}, ${durationMs})"`, { windowsHide: true });
}
