import type { ChatLanguage } from '../types/media.ts';

const TAMIL_CHARS = 'அஆஇஈஉஊ஋஌எஏஐஒஓஔகஙசஜஞடணதநபமயரறலளழவஶஷஸஹ';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isSafeHttpUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function detectLanguage(text: string): ChatLanguage {
  for (const char of text) {
    if (TAMIL_CHARS.includes(char)) return 'tamil';
  }
  return 'english';
}
