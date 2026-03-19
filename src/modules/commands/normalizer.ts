const WAKE_WORDS = ['дариус', 'darius'];

const FILLER_PREFIXES = [
  'пожалуйста',
  'можешь',
  'можно',
  'скажи',
  'покажи',
  'расскажи',
  'подскажи',
  'давай',
  'ну',
  'а',
  'эй',
  'слушай',
];

export function normalizeCommand(raw: string): string {
  let text = raw.trim().toLowerCase();

  // Remove wake word from the beginning
  for (const ww of WAKE_WORDS) {
    if (text.startsWith(ww)) {
      text = text.slice(ww.length).replace(/^[,\s]+/, '');
    }
  }

  // Remove filler prefixes
  for (const filler of FILLER_PREFIXES) {
    if (text.startsWith(filler + ' ')) {
      text = text.slice(filler.length).trim();
    }
  }

  // Remove trailing punctuation
  text = text.replace(/[.!?]+$/, '').trim();

  return text;
}
