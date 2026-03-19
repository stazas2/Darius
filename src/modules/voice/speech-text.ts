/**
 * Convert written text to speech-friendly text.
 * Replaces symbols that TTS can't pronounce with words.
 */
export function toSpeechText(text: string): string {
  return text
    .replace(/(\d+)\s*°C/g, '$1 градусов по Цельсию')
    .replace(/(\d+)\s*°F/g, '$1 градусов по Фаренгейту')
    .replace(/(\d+)\s*°/g, '$1 градусов')
    .replace(/(\d+)\s*км\/ч/g, '$1 километров в час')
    .replace(/(\d+)\s*м\/с/g, '$1 метров в секунду')
    .replace(/%/g, ' процентов')
    .replace(/—/g, ', ')
    .replace(/\n+/g, '. ');
}
