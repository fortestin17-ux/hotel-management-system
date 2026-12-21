import fs from 'node:fs';
import path from 'node:path';

const localeDir = path.resolve('src/i18n/locales');
const base = JSON.parse(fs.readFileSync(path.join(localeDir, 'en.json'), 'utf8'));
const roomKeys = ['rt_accessible_suite', 'rt_family_residence', 'rt_wellness_studio'];
const searchKeys = [
  'adultCount', 'adultCount_plural', 'childCount', 'childCount_plural',
  'checkingAvailability', 'invalidDates', 'nightCount', 'nightCount_plural',
  'noMatchingRooms', 'occupancySummary'
];

for (const file of fs.readdirSync(localeDir).filter(name => name.endsWith('.json') && !['en.json', 'vi.json'].includes(name))) {
  const filename = path.join(localeDir, file);
  const locale = JSON.parse(fs.readFileSync(filename, 'utf8'));
  locale.roomTypes ??= {};
  locale.search ??= {};
  for (const key of roomKeys) locale.roomTypes[key] ??= base.roomTypes[key];
  for (const key of searchKeys) locale.search[key] ??= base.search[key];
  fs.writeFileSync(filename, `${JSON.stringify(locale, null, 2)}\n`, 'utf8');
}
