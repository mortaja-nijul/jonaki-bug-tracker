import { rules } from '../config';

const small = new Set(['the', 'a', 'an', 'is', 'are', 'on', 'in', 'of', 'to', 'and', 'or', 'for', 'with', 'when', 'not', 'does', 'do', 'at', 'it', 'by', 'after', 'এ', 'ও', 'না', 'হয়', 'করে', 'থেকে']);
/** "Transfers are sent twice!" -> transfer, sent, twice */
export const words = (text: string) => new Set(text.toLowerCase().normalize('NFC').split(/[^\p{L}\p{M}\p{N}]+/u)
  .filter((w) => w && !small.has(w)).map((w) => (/^[a-z]{4,}$/.test(w) ? w.replace(/(ing|ed|es|s)$/, '') : w)));

/** How much two titles have in common: 0 is nothing, 1 is the same words. */
export function likeness(a: string, b: string): number {
  const one = words(a), two = words(b);
  if (!one.size || !two.size) return 0;
  const same = [...one].filter((w) => two.has(w)).length;
  // One shared word is not enough to call two bugs similar.
  return same < 2 ? 0 : (2 * same) / (one.size + two.size);
}
export const mostSimilar = <T extends { title: string }>(title: string, list: T[]) => list
  .map((item) => ({ item, score: likeness(title, item.title) })).filter((x) => x.score >= rules.similarFrom)
  .sort((a, b) => b.score - a.score).slice(0, 3).map((x) => x.item);
