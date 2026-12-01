export type LyricLine = {
  timeMs: number;
  text: string;
  translation?: string;
};

type ParsedLine = {
  timeMs: number;
  text: string;
};

const TIME_TAG = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

function parseLrcText(text: string): ParsedLine[] {
  const lines: ParsedLine[] = [];

  for (const rawLine of text.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      continue;
    }

    const matches = Array.from(trimmed.matchAll(TIME_TAG));
    if (matches.length === 0) {
      continue;
    }

    const content = trimmed.replace(TIME_TAG, '').trim();
    if (!content) {
      continue;
    }

    for (const match of matches) {
      const minutes = Number(match[1] ?? 0);
      const seconds = Number(match[2] ?? 0);
      const fraction = match[3] ?? '0';
      const milliseconds =
        fraction.length === 3
          ? Number(fraction)
          : fraction.length === 2
            ? Number(fraction) * 10
            : Number(fraction) * 100;

      lines.push({
        timeMs: minutes * 60_000 + seconds * 1000 + milliseconds,
        text: content,
      });
    }
  }

  return lines.sort((a, b) => a.timeMs - b.timeMs);
}

function mergeTranslation(lines: ParsedLine[], translated: ParsedLine[]): LyricLine[] {
  if (translated.length === 0) {
    return lines;
  }

  const sameLength = translated.length === lines.length;
  return lines.map((line, index) => {
    const translation = sameLength
      ? translated[index]
      : translated.reduce<ParsedLine | undefined>((closest, candidate) => {
          const distance = Math.abs(candidate.timeMs - line.timeMs);
          if (distance > 2000) {
            return closest;
          }
          if (!closest) {
            return candidate;
          }
          return Math.abs(closest.timeMs - line.timeMs) <= distance ? closest : candidate;
        }, undefined);

    return {
      ...line,
      ...(translation?.text ? { translation: translation.text } : {}),
    };
  });
}

export function parseLyrics(original: string, translated?: string): LyricLine[] {
  const originalLines = parseLrcText(original);
  if (originalLines.length === 0) {
    const plain = original
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((text) => ({ timeMs: -1, text }));
    return plain;
  }

  const translatedLines = translated ? parseLrcText(translated) : [];
  return mergeTranslation(originalLines, translatedLines);
}

export function findLyricIndex(lines: LyricLine[], positionMs: number): number {
  if (lines.length === 0) {
    return -1;
  }

  let low = 0;
  let high = lines.length - 1;
  let result = -1;

  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const line = lines[middle];
    if (!line) {
      break;
    }

    if (line.timeMs <= positionMs) {
      result = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }

  return result;
}
