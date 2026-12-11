import type { Finish } from './material.ts';
import { dateKey } from './table.ts';

export interface Settings {
  audio: boolean;
  finish: Finish;
  guide: boolean;
  reduced: boolean;
}
export interface Book {
  best: Record<string, number>;
  daily: Record<string, number>;
  wins: number;
  pots: number;
  longest: number;
  games: number;
  rack: string;
  last: string;
  settings: Settings;
}
const key = 'pocket-atlas-v1';

export function openBook(): Book {
  const base: Book = {
    best: {},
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
    const data = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (
      data &&
      data.best &&
      data.daily &&
      typeof data.rack === 'string' &&
      data.settings &&
      ['emerald', 'marine', 'wine'].includes(data.settings.finish)
    )
      return { ...base, ...data, settings: { ...base.settings, ...data.settings } };
  } catch {
    /* A private tab can play without persistent storage. */
  }
  return base;
}
export function save(book: Book) {
  try {
    localStorage.setItem(key, JSON.stringify(book));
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
