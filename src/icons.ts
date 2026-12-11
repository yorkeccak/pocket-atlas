const paths: Record<string, string> = {
  audio: 'M11 4 5.5 9H2v6h3.5L11 20zM15 8a5.5 5.5 0 0 1 0 8M18 4.8a10 10 0 0 1 0 14.4',
  muted: 'M11 4 5.5 9H2v6h3.5L11 20zM16 9l6 6m0-6-6 6',
  settings:
    'M3 7h5m4 0h9M3 17h9m4 0h5M12 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M17 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  help: 'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0M8.9 9.1a3.11 3.11 0 1 1 5 2.55C12.3 12.8 12 13 12 14.1M12 17.4h.01',
  sun: 'M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  shuffle:
    'M3 6h2c6 0 8 12 14 12h2m-3-3 3 3-3 3M3 18h2c2.1 0 4-2 5-3.5M14 9c1.3-2 2.5-3 5-3h2m-3-3 3 3-3 3',
  down: 'm5 9 7 7 7-7',
  right: 'm9 5 7 7-7 7',
  restart: 'M3 11a9 9 0 1 1 2 7 M3 4v7h7',
  replay: 'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0M10 8l6 4-6 4z',
  share:
    'M12 14V2m-4 4 4-4 4 4M7 10H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-2',
  close: 'm5 5 14 14M19 5 5 19',
  tick: 'm4 12 5 5L20 6',
  play: 'M6 4l13 8-13 8z',
  pause: 'M8 5v14m8-14v14',
  previous: 'M19 5 8 12l11 7zM5 5v14',
  next: 'M5 5l11 7-11 7zM19 5v14',
  search: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M15.5 15.5 21 21',
  copy: 'M8 8h12v13H8zM4 16H3V3h12v1',
  save: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  ball: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  cup: 'M6 3h12v6a6 6 0 0 1-12 0zM12 15v5m-5 1h10M6 5H2v2a4 4 0 0 0 4 4M18 5h4v2a4 4 0 0 1-4 4',
  rotate: 'M9 3h6a6 6 0 0 1 6 6v6m-3-3 3 3 3-3M15 21H9a6 6 0 0 1-6-6V9m-3 3 3-3 3 3',
};
export function icon(name: string) {
  return (
    '<svg class="glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    paths[name] +
    '"/></svg>'
  );
}
export function mountIcons() {
  document
    .querySelectorAll<HTMLElement>('[data-icon]')
    .forEach((el) => (el.outerHTML = icon(el.dataset.icon!)));
}
