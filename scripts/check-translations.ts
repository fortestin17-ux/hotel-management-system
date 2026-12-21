/**
 * Hotel management - automated translation validation.
 *
 * Run with: npm run check-i18n
 *
 * WHY THIS EXISTS IN THIS FORM
 * ----------------------------
 * The previous version reported "SUCCESS: 100% Key Parity and Translation
 * Integrity" while three separate classes of defect were present:
 *
 *   1. It only iterated the keys of en.json, so a key that existed in the ten
 *      other locales but NOT in English was invisible. Five such dead
 *      `footer.*` keys had drifted into every non-English file.
 *   2. It never verified that keys referenced from source code actually exist.
 *      No locale defined the `roomTypes` namespace, yet `localization.ts`
 *      requested it, so every room name and description rendered in the UI as
 *      the literal string "roomTypes.rt_ocean_suite.name".
 *   3. It counted hardcoded JSX strings and then exited 0 regardless.
 *
 * This version fails the build on each of those, and ratchets the hardcoded
 * string count so new untranslated labels cannot be introduced silently.
 */

import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const LOCALES_DIR = path.resolve(ROOT, 'src/i18n/locales');
const SRC_DIR = path.resolve(ROOT, 'src');
const COMPONENTS_DIR = path.resolve(ROOT, 'src/components');

const LOCALES = ['en', 'zh-CN', 'ar', 'vi', 'zh-HK', 'pa', 'el', 'it', 'hi', 'tl', 'ko'];
const BASE_LOCALE = 'en';

/**
 * Hardcoded-string ratchet.
 *
 * This is the count of heuristic candidates accepted at the time of the
 * compliance audit. It must only ever go DOWN. Lower it whenever strings are
 * externalised; never raise it to make a build pass.
 */
const HARDCODED_BUDGET = 93;

type Json = Record<string, any>;

function readLocale(locale: string): Json | null {
  const file = path.join(LOCALES_DIR, `${locale}.json`);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function flatten(obj: Json, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const key of Object.keys(obj)) {
    const full = prefix ? `${prefix}.${key}` : key;
    const value = obj[key];
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      for (const [k, v] of flatten(value, full)) out.set(k, v);
    } else if (typeof value === 'string') {
      out.set(full, value);
    } else {
      out.set(full, String(value));
    }
  }
  return out;
}

/** Brand names, URLs and codes are expected to read the same in every locale. */
function isBrandOrTechnical(key: string, val: string): boolean {
  const upper = val.toUpperCase();
  if (upper.includes('SAMPLE')) return true;
  if (upper.includes('HTTP')) return true;
  if (upper.includes('EMAIL:')) return true;
  if (/^[\s\d\W]*$/.test(val)) return true;
  return (
    key.includes('brand') ||
    key.includes('location') ||
    key.includes('phone') ||
    key.includes('email') ||
    key.includes('copyright')
  );
}

function walkFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (fs.statSync(full).isDirectory()) walkFiles(full, out);
    else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) out.push(full);
  }
  return out;
}

/**
 * Collects translation keys referenced with a literal string, e.g. t('nav.home').
 * Template-literal keys such as t(`roles.${role}`) are reported separately as
 * dynamic prefixes, since their full key cannot be known statically.
 */
function collectReferencedKeys(files: string[]): {
  literal: Map<string, string[]>;
  dynamicPrefixes: Set<string>;
} {
  const literal = new Map<string, string[]>();
  const dynamicPrefixes = new Set<string>();

  // t('a.b.c')  /  t("a.b.c")  - optionally followed by , options
  const literalRe = /\bt\(\s*(['"])([A-Za-z][\w.-]*(?:\.[\w-]+)+)\1/g;
  // t(`a.b.${x}`) - capture the static prefix before the interpolation
  const dynamicRe = /\bt\(\s*`([A-Za-z][\w.-]*?)\.\$\{/g;

  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);

    for (const m of src.matchAll(literalRe)) {
      const key = m[2];
      if (!literal.has(key)) literal.set(key, []);
      literal.get(key)!.push(rel);
    }
    for (const m of src.matchAll(dynamicRe)) {
      dynamicPrefixes.add(m[1]);
    }
  }

  return { literal, dynamicPrefixes };
}

/** Heuristic scan for user-visible English text sitting directly in JSX. */
function scanHardcoded(files: string[]): string[] {
  const found: string[] = [];
  const jsxTextRe = /<([a-z][a-z0-9]*)\b[^>]*>([A-Z][a-zA-Z0-9\s,&.!?'’\-]{5,})<\/\1>/g;

  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);

    for (const m of src.matchAll(jsxTextRe)) {
      const text = m[2];
      const upper = text.toUpperCase();
      if (
        upper.includes('SAMPLE') ||
        upper.includes('AUD') ||
        upper.includes('GST') ||
        upper.includes('AEST') ||
        m[0].includes('{t(') ||
        m[0].includes('getLocalized')
      ) {
        continue;
      }
      found.push(`${rel}: ${text.trim().slice(0, 70)}`);
    }
  }
  return found;
}

function run(): void {
  const failures: string[] = [];
  const warnings: string[] = [];

  console.log('====================================================');
  console.log(' SAMPLE SYSTEM E - I18N VALIDATION');
  console.log('====================================================\n');

  // ---- Load every locale -------------------------------------------------
  const base = readLocale(BASE_LOCALE);
  if (!base) {
    console.error(`CRITICAL: ${BASE_LOCALE}.json is missing.`);
    process.exit(1);
  }
  const baseKeys = flatten(base);

  const loaded = new Map<string, Map<string, string>>();
  for (const locale of LOCALES) {
    const data = readLocale(locale);
    if (!data) {
      failures.push(`Locale file missing: ${locale}.json`);
      continue;
    }
    loaded.set(locale, flatten(data));
  }

  console.log(`[1/5] Key parity           base=${BASE_LOCALE} keys=${baseKeys.size}`);

  // ---- 1. Bidirectional parity ------------------------------------------
  for (const [locale, keys] of loaded) {
    const missing: string[] = [];
    const extra: string[] = [];
    const empty: string[] = [];
    const untranslated: string[] = [];

    for (const [key, baseVal] of baseKeys) {
      const val = keys.get(key);
      if (val === undefined) {
        missing.push(key);
      } else if (val.trim() === '') {
        empty.push(key);
      } else if (
        locale !== BASE_LOCALE &&
        val === baseVal &&
        baseVal.length > 25 &&
        !isBrandOrTechnical(key, baseVal)
      ) {
        untranslated.push(key);
      }
    }

    // The reverse direction the previous script could not see.
    for (const key of keys.keys()) {
      if (!baseKeys.has(key)) extra.push(key);
    }

    if (missing.length) failures.push(`[${locale}] ${missing.length} key(s) missing: ${missing.slice(0, 8).join(', ')}`);
    if (extra.length) failures.push(`[${locale}] ${extra.length} key(s) absent from ${BASE_LOCALE}.json (dead or untracked): ${extra.slice(0, 8).join(', ')}`);
    if (empty.length) failures.push(`[${locale}] ${empty.length} empty value(s): ${empty.slice(0, 8).join(', ')}`);
    if (untranslated.length) failures.push(`[${locale}] ${untranslated.length} value(s) identical to English: ${untranslated.slice(0, 8).join(', ')}`);

    const status = missing.length || extra.length || empty.length || untranslated.length ? 'FAIL' : ' ok ';
    console.log(`        [${status}] ${locale.padEnd(6)} ${keys.size} keys`);
  }

  // ---- 2. Keys referenced from source must exist -------------------------
  const sourceFiles = walkFiles(SRC_DIR);
  const { literal, dynamicPrefixes } = collectReferencedKeys(sourceFiles);
  console.log(`\n[2/5] Referenced keys      literal=${literal.size} dynamic prefixes=${dynamicPrefixes.size}`);

  const unresolved: string[] = [];
  for (const [key, files] of literal) {
    if (!baseKeys.has(key)) {
      unresolved.push(`${key}  (${files[0]})`);
    }
  }
  if (unresolved.length) {
    failures.push(
      `${unresolved.length} key(s) requested by components but absent from ${BASE_LOCALE}.json - these render as raw key text:\n        - ` +
        unresolved.slice(0, 15).join('\n        - ')
    );
  }
  console.log(`        [${unresolved.length ? 'FAIL' : ' ok '}] ${unresolved.length} unresolved reference(s)`);

  // Dynamic prefixes must at least exist as a namespace.
  const danglingPrefixes: string[] = [];
  for (const prefix of dynamicPrefixes) {
    const hasAny = [...baseKeys.keys()].some(k => k.startsWith(`${prefix}.`));
    if (!hasAny) danglingPrefixes.push(prefix);
  }
  if (danglingPrefixes.length) {
    failures.push(`Dynamic key namespace(s) with no entries in ${BASE_LOCALE}.json: ${danglingPrefixes.join(', ')}`);
  }
  console.log(`        [${danglingPrefixes.length ? 'FAIL' : ' ok '}] ${danglingPrefixes.length} dangling namespace(s)`);

  // ---- 3. Encoding integrity --------------------------------------------
  console.log('\n[3/5] Encoding integrity');
  let corrupt = 0;
  for (const [locale, keys] of loaded) {
    for (const [key, val] of keys) {
      if (val.includes('�')) {
        failures.push(`[${locale}] replacement character in ${key}`);
        corrupt++;
      }
    }
  }
  console.log(`        [${corrupt ? 'FAIL' : ' ok '}] ${corrupt} corrupted value(s)`);

  // ---- 4. Interpolation placeholder parity ------------------------------
  console.log('\n[4/5] Placeholder parity');
  let placeholderIssues = 0;
  const placeholderRe = /\{\{\s*([\w.]+)\s*\}\}/g;
  for (const [key, baseVal] of baseKeys) {
    const expected = new Set([...baseVal.matchAll(placeholderRe)].map(m => m[1]));
    if (!expected.size) continue;

    for (const [locale, keys] of loaded) {
      if (locale === BASE_LOCALE) continue;
      const val = keys.get(key);
      if (val === undefined) continue;
      const actual = new Set([...val.matchAll(placeholderRe)].map(m => m[1]));
      for (const ph of expected) {
        if (!actual.has(ph)) {
          failures.push(`[${locale}] ${key} drops placeholder {{${ph}}}`);
          placeholderIssues++;
        }
      }
    }
  }
  console.log(`        [${placeholderIssues ? 'FAIL' : ' ok '}] ${placeholderIssues} placeholder mismatch(es)`);

  // ---- 5. Hardcoded JSX text ratchet ------------------------------------
  const componentFiles = walkFiles(COMPONENTS_DIR);
  const hardcoded = scanHardcoded(componentFiles);
  console.log(`\n[5/5] Hardcoded JSX text   found=${hardcoded.length} budget=${HARDCODED_BUDGET}`);

  if (hardcoded.length > HARDCODED_BUDGET) {
    const overBy = hardcoded.length - HARDCODED_BUDGET;
    failures.push(
      `${hardcoded.length} hardcoded JSX string(s) exceeds the budget of ${HARDCODED_BUDGET} by ${overBy}. ` +
        `Externalise the new strings or they will never translate.\n        - ` +
        hardcoded.slice(0, 15).join('\n        - ')
    );
    console.log(`        [FAIL] over budget by ${overBy}`);
  } else {
    if (hardcoded.length < HARDCODED_BUDGET) {
      warnings.push(
        `Hardcoded strings are down to ${hardcoded.length}. Lower HARDCODED_BUDGET in this script to ${hardcoded.length} to lock the improvement in.`
      );
    }
    console.log(`        [ ok ] within budget`);
  }

  // ---- Report ------------------------------------------------------------
  console.log('\n====================================================');

  if (warnings.length) {
    console.log('\nNOTES:');
    warnings.forEach(w => console.log(`  - ${w}`));
  }

  if (failures.length) {
    console.error(`\nFAILED - ${failures.length} issue group(s):\n`);
    failures.forEach(f => console.error(`  x ${f}`));
    console.error('');
    process.exit(1);
  }

  console.log(`\nPASSED - ${LOCALES.length} locales, ${baseKeys.size} keys, no unresolved references.`);
  console.log(`         ${hardcoded.length} hardcoded JSX string(s) remain (tracked, within budget).\n`);
}

run();
