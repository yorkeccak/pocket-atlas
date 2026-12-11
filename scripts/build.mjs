import { build, transform } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, watch } from 'node:fs';
import { resolve } from 'node:path';

const read = (path) => readFileSync(path, 'utf8');
function font(family, style = 'normal') {
  return (
    'data:font/woff2;base64,' +
    readFileSync(
      `node_modules/@fontsource-variable/${family}/files/${family}-latin-wght-${style}.woff2`,
    ).toString('base64')
  );
}
async function compile() {
  const js = await build({
    entryPoints: ['src/main.ts'],
    bundle: true,
    format: 'iife',
    target: 'es2022',
    minify: true,
    write: false,
    charset: 'utf8',
  });
  const fonts = read('src/style.css')
    .replace('FONT_MANROPE', font('manrope'))
    .replace('FONT_SERIF', font('fraunces'))
    .replace('FONT_ITALIC', font('fraunces', 'italic'));
  const css = await transform(fonts, { loader: 'css', minify: true, target: 'es2022' });
  const notices = ['LICENSE', 'THIRD_PARTY.md'].map(read).join('\n').replaceAll('--', '- -');
  const html =
    read('src/index.html')
      .replace('/* STYLE */', () => css.code)
      .replace('/* GAME */', () => js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')) +
    '\n<!--\n' +
    notices +
    '\n-->\n';
  mkdirSync('dist', { recursive: true });
  writeFileSync('dist/index.html', html);
  console.log(
    `Ready: ${resolve('dist/index.html')} (${(Buffer.byteLength(html) / 1024).toFixed(0)} KiB)`,
  );
}
await compile();
if (process.argv.includes('--watch')) {
  let timer;
  console.log('Watching src/ - refresh the file in your browser after a rebuild.');
  watch('src', () => {
    clearTimeout(timer);
    timer = setTimeout(() => compile().catch((e) => console.error(e.message)), 100);
  });
}
