// Regenerates data/airports/airports.json from OurAirports (public domain).
// Usage: node scripts/build-airports.mjs <dir containing airports.csv and countries.csv>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import tzlookup from '@photostructure/tz-lookup';

const dir = process.argv[2];
if (!dir) throw new Error('usage: node scripts/build-airports.mjs <csv-dir>');

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') (row.push(cell), (cell = ''));
    else if (c === '\n') (row.push(cell), rows.push(row), (row = []), (cell = ''));
    else if (c !== '\r') cell += c;
  }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

const read = (name) => parseCsv(readFileSync(join(dir, name), 'utf8'));
const countries = new Map(read('countries.csv').map((c) => [c.code, c.name]));
const overrides = JSON.parse(readFileSync('data/airports/city-overrides.json', 'utf8'));
const rank = { large_airport: 3, medium_airport: 2, small_airport: 1 };
const byIata = new Map();

for (const a of read('airports.csv')) {
  const iata = a.iata_code;
  if (!/^[A-Z]{3}$/.test(iata) || !rank[a.type]) continue;
  if (a.type === 'small_airport' && a.scheduled_service !== 'yes') continue;
  const score = rank[a.type] + (a.scheduled_service === 'yes' ? 10 : 0);
  if ((byIata.get(iata)?.score ?? -1) >= score) continue;
  const latitude = Number(a.latitude_deg);
  const longitude = Number(a.longitude_deg);
  byIata.set(iata, {
    score,
    airport: {
      iata,
      icao: a.icao_code || null,
      name: a.name,
      city: overrides[iata] ?? (a.municipality || a.name),
      country: countries.get(a.iso_country) ?? a.iso_country,
      countryCode: a.iso_country,
      latitude,
      longitude,
      timeZone: tzlookup(latitude, longitude),
      flagId: a.iso_country.toLowerCase(),
    },
  });
}

const out = [...byIata.keys()].sort().map((k) => byIata.get(k).airport);
writeFileSync(
  'data/airports/airports.json',
  `[\n${out.map((a) => JSON.stringify(a)).join(',\n')}\n]\n`,
);
console.log(`wrote ${out.length} airports`);
