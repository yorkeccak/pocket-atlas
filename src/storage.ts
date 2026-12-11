import type { Finish } from './material.ts';
import { dateKey, lookup } from './table.ts';

export interface Settings {
  audio: boolean;
  finish: Finish;
  guide: boolean;
  reduced: boolean;
}
export interface Book {
  best: Record<string, number>;
  breaks: Record<string, number>;
  daily: Record<string, number>;
  wins: number;
  pots: number;
  longest: number;
  games: number;
  rack: string;
  last: string;
  settings: Settings;
}
const storageSlot = 'pocket-atlas-v1';

function scores(raw: unknown, kind: 'best' | 'breaks' | 'daily') {
  const result: Record<string, number> = {};
  if (raw && typeof raw === 'object')
    for (const [id, count] of Object.entries(raw)) {
      const validKey = kind === 'daily' ? /^20\d\d-\d\d-\d\d$/.test(id) : lookup.has(id);
      if (
        validKey &&
        Number.isSafeInteger(count) &&
        (kind === 'breaks' ? count >= 0 && count <= 6 : count > 0)
      )
        result[id] = count;
    }
  return result;
}

export function openBook(): Book {
  const base: Book = {
    best: {},
    breaks: {},
    daily: {},
    wins: 0,
    pots: 0,
    longest: 0,
    games: 0,
    rack: '',
    last: '',
    settings: {
      audio: true,
      finish: 'emerald',
      guide: true,
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
    },
  };
  try {
    const data = JSON.parse(localStorage.getItem(storageSlot) ?? 'null');
    if (data && typeof data === 'object') {
      for (const k of ['daily', 'breaks', 'best'] as const) base[k] = scores(data[k], k);
      for (const k of ['wins', 'pots', 'longest', 'games'] as const)
        if (Number.isSafeInteger(data[k]) && data[k] >= 0) base[k] = data[k];
      for (const k of ['rack', 'last'] as const)
        if (typeof data[k] === 'string' && data[k].length <= 3500) base[k] = data[k];
      for (const k of ['audio', 'guide', 'reduced'] as const)
        if (typeof data.settings?.[k] === 'boolean') base.settings[k] = data.settings[k];
      const finish = data.settings?.finish;
      if (['emerald', 'marine', 'wine'].includes(finish)) base.settings.finish = finish;
    }
  } catch {
    /* A private tab can play without persistent storage. */
  }
  return base;
}
export function save(book: Book) {
  try {
    localStorage.setItem(storageSlot, JSON.stringify(book));
    return true;
  } catch {
    return false;
  }
}

export function streak(book: Book) {
  const today = Date.parse(dateKey());
  let count = 0;
  for (let day = 0; day <= Object.keys(book.daily).length + 1; day++) {
    if (book.daily[dateKey(new Date(today - day * 86400000))]) count++;
    else if (day > 0) break;
  }
  return count;
}
