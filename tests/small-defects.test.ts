import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';
import { isolateLtr, formatAUD } from '../src/utils/formatters';

describe('isolateLtr', () => {
  it('wraps a figure in left-to-right isolates so "$0" is not shown as "0$" in Arabic', () => {
    const out = isolateLtr(formatAUD(0));
    expect(out.startsWith('\u2066') && out.endsWith('\u2069')).toBe(true);
    expect(out).toContain('$0');
  });
});

describe('booking confirmation does not claim an email was sent', () => {
  const dir = 'src/i18n/locales';
  for (const file of readdirSync(dir).filter(f => f.endsWith('.json'))) {
    it(file, () => {
      const j = JSON.parse(readFileSync(`${dir}/${file}`, 'utf8'));
      expect(j.wizard.confirmationEmailSent).toBeUndefined();
      expect(typeof j.wizard.keepReference).toBe('string');
    });
  }
});

describe('money figures in a right-to-left page', () => {
  it('are isolated left to right in Arabic and unchanged otherwise', async () => {
    const { formatAUD, formatAUDExact } = await import('../src/utils/formatters');
    document.documentElement.setAttribute('dir', 'ltr');
    expect(formatAUD(1200)).toBe('$1,200');
    document.documentElement.setAttribute('dir', 'rtl');
    expect(formatAUD(1200)).toBe('⁦$1,200⁩');
    expect(formatAUDExact(82.5)).toBe('⁦$82.50⁩');
    document.documentElement.setAttribute('dir', 'ltr');
  });
});
