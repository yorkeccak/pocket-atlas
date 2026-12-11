// Extract once. The game ships with the prepared tables, so playing and building need no GIS stack.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { feature } from 'topojson-client';
import iso from 'i18n-iso-countries';
import world from 'world-atlas/countries-10m.json' with { type: 'json' };
import smallScale from 'world-atlas/countries-50m.json' with { type: 'json' };
import states from 'us-atlas/states-10m.json' with { type: 'json' };

const records = new Map();
const names = new Intl.DisplayNames('en-GB', { type: 'region', style: 'long' });
const overrides = {
  US: 'United States',
  GB: 'United Kingdom',
  TR: 'Türkiye',
  VA: 'Vatican City',
  CD: 'DR Congo',
  CG: 'Republic of the Congo',
  PS: 'Palestine',
  TL: 'Timor-Leste',
  HK: 'Hong Kong',
  MO: 'Macao',
  CN: 'China',
  TW: 'Taiwan',
  XK: 'Kosovo',
  BQ: 'Caribbean Netherlands',
  GS: 'South Georgia and the South Sandwich Islands',
  UM: 'US Outlying Islands',
  VI: 'US Virgin Islands',
  CI: 'Côte d’Ivoire',
  BA: 'Bosnia and Herzegovina',
  KR: 'South Korea',
  KP: 'North Korea',
  CZ: 'Czechia',
  TZ: 'Tanzania',
  NZ: 'New Zealand',
  CV: 'Cabo Verde',
  SZ: 'Eswatini',
  FK: 'Falkland Islands',
  SH: 'Saint Helena',
  RE: 'Réunion',
  ST: 'São Tomé and Príncipe',
};
function outlines(geometry) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return polygons.map(([outer]) => outer);
}
function add(id, rings, name) {
  if (!id || !rings.length) return;
  if (records.has(id)) records.get(id).rings.push(...rings);
  else records.set(id, { id, name: name ?? overrides[id] ?? names.of(id), rings });
}

// Natural Earth groups these islands and overseas departments with their parent geometry.
function territory(parent, x, y) {
  if (parent === 'FR') {
    if (x < -45 && y < 9) return 'GF';
    if (x < -58 && y > 15) return 'GP';
    if (x < -58) return 'MQ';
    if (x > 50 && y < -15) return 'RE';
    if (x > 40 && y < -7) return 'YT';
  }
  if (parent === 'NL' && x < 0) return 'BQ';
  if (parent === 'NO' && (y > 74 || (x < 0 && y > 70))) return 'SJ';
  if (parent === 'NO' && y < 0) return 'BV';
  if (parent === 'NZ' && y > -11) return 'TK';
  if (parent === 'Indian Ocean Ter.') return x > 100 ? 'CX' : 'CC';
  return parent;
}
for (const item of feature(world, world.objects.countries).features) {
  const raw = item.properties.name;
  const code = iso.numericToAlpha2(item.id) || { Kosovo: 'XK', 'Indian Ocean Ter.': raw }[raw];
  if (!code || code === 'VA' || raw === 'Ashmore and Cartier Is.') continue;
  for (const ring of outlines(item.geometry)) add(territory(code, ...ring[0]), [ring]);
}
// Vatican City collapses to a line at the 10m file's quantisation.
const vatican = feature(smallScale, smallScale.objects.countries).features.find(
  (x) => x.id === '336',
);
add('VA', outlines(vatican.geometry));
const abbreviations =
  'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(
    ' ',
  );
const stateFeatures = feature(states, states.objects.states)
  .features.filter((x) => +x.id <= 56 && +x.id !== 11)
  .sort((a, b) => Number(a.id) - Number(b.id));
stateFeatures.forEach(({ geometry, properties }, i) =>
  add('US-' + abbreviations[i], outlines(geometry), properties.name),
);
for (const code of Object.keys(iso.getAlpha2Codes())) {
  if (!records.has(code)) throw Error('Missing territory: ' + code);
}
if (records.size !== 300 || stateFeatures.length !== 50) throw Error('Incomplete atlas');
const tables = [...records.values()].sort((a, b) => a.id.localeCompare(b.id, 'en'));
const result = spawnSync('python3', ['-u', 'scripts/shape.py'], {
  input: JSON.stringify(tables),
  stdio: ['pipe', 'pipe', 'inherit'],
  maxBuffer: 64 * 1024 * 1024,
  env: { ...process.env, OPENBLAS_NUM_THREADS: '1', OMP_NUM_THREADS: '1' },
});
if (result.status !== 0) throw result.error || Error('Could not prepare outlines');
writeFileSync('src/atlas.json', result.stdout);
console.log('Saved ' + tables.length + ' tables.');
