// @vitest-environment node

import { describe, it, expect } from 'vitest';
import { TABLES, RPC } from '../src/services/tables';
import {
  centsToAud,
  audToCents,
  propertyImageFallback,
  propertyGalleryFallback,
  roomImageFallback
} from '../src/services/hotelRepository';
import fs from 'fs';
import path from 'path';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'supabase/migrations');

/**
 * Concatenates every migration. Read as a set rather than by filename, so
 * renaming or splitting a migration does not silently disable these checks.
 */
function allMigrationSql(): string {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter(f => f.endsWith('.sql'))
    .sort()
    .map(f => fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'))
    .join('\n');
}

describe('table naming convention', () => {

  it('uses lowercase snake_case throughout', () => {
    for (const name of Object.values(TABLES)) {
      expect(name).toMatch(/^[a-z][a-z0-9_]*$/);
    }
  });

  it('maps every table to a distinct physical name', () => {
    const names = Object.values(TABLES);
    expect(new Set(names).size).toBe(names.length);
  });

  it('covers all 23 tables created by the migrations', () => {
    expect(Object.keys(TABLES)).toHaveLength(23);
  });

  /**
   * The code's table map and the migration must agree. A rename in one place
   * and not the other produces a 404 at runtime, or worse, a hit on another
   * project's table.
   */
  it('every mapped table is created by the migrations', () => {
    const sql = allMigrationSql();
    for (const [key, name] of Object.entries(TABLES)) {
      expect(sql, `${key} (${name}) is not created in the migrations`).toContain(
        `create table if not exists public.${name}`
      );
    }
  });

  it('every mapped RPC is actually created by the migrations', () => {
    const sql = allMigrationSql();
    for (const [key, name] of Object.entries(RPC)) {
      const original = name;
      expect(sql, `${key} (${original}) is not created in 0002`).toContain(
        `create or replace function public.${original}`
      );
    }
  });

  /**
   * `grant ... on all tables in schema public` would hand privileges on every
   * other tables to anon/authenticated.
   */
  it('the RLS migration never grants across the whole public schema', () => {
    const dir = path.resolve(process.cwd(), 'supabase/migrations');

    // Strip `--` line comments: the migration *discusses* these statements in
    // prose explaining why they are not used, and that prose is not SQL.
    const executable = (file: string) =>
      fs
        .readFileSync(path.join(dir, file), 'utf8')
        .split('\n')
        .filter(line => !line.trimStart().startsWith('--'))
        .join('\n');

    for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.sql'))) {
      const sql = executable(file);
      expect(sql, `${file} grants on all tables in a schema`).not.toMatch(
        /on\s+all\s+tables\s+in\s+schema/i
      );
      expect(sql, `${file} grants on all sequences in a schema`).not.toMatch(
        /on\s+all\s+sequences\s+in\s+schema/i
      );
      expect(sql, `${file} alters default privileges`).not.toMatch(
        /alter\s+default\s+privileges/i
      );
    }
  });

  it('no migration still references the abandoned dedicated schema', () => {
    const dir = path.resolve(process.cwd(), 'supabase/migrations');
    for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.sql'))) {
      const sql = fs.readFileSync(path.join(dir, file), 'utf8');
      expect(sql, `${file} still mentions system_e_hotel`).not.toContain('system_e_hotel');
    }
  });
});

describe('money conversion', () => {
  it('converts cents to whole AUD', () => {
    expect(centsToAud(89000)).toBe(890);
    expect(centsToAud(0)).toBe(0);
  });

  it('converts AUD to cents', () => {
    expect(audToCents(890)).toBe(89000);
    expect(audToCents(0)).toBe(0);
  });

  it('round-trips without drift', () => {
    for (const aud of [1, 99, 450, 890, 1250, 26700]) {
      expect(centsToAud(audToCents(aud))).toBe(aud);
    }
  });

  it('treats null and undefined as zero rather than NaN', () => {
    expect(centsToAud(null)).toBe(0);
    expect(centsToAud(undefined)).toBe(0);
    expect(audToCents(null)).toBe(0);
    expect(audToCents(undefined)).toBe(0);
  });
});

describe('database media fallbacks', () => {
  it('always supplies a property hero when Supabase has no image URL', () => {
    expect(propertyImageFallback('luxury_resort')).toMatch(/hero_coastal_resort/);
    expect(propertyImageFallback('alpine_lodge')).toMatch(/property_alpine_lodge/);
  });

  it('supplies a non-empty gallery without sharing a mutable array', () => {
    const first = propertyGalleryFallback('luxury_resort');
    const second = propertyGalleryFallback('luxury_resort');
    expect(first.length).toBeGreaterThanOrEqual(4);
    expect(first).not.toBe(second);
    expect(first.every(Boolean)).toBe(true);
  });

  it('selects a suitable bundled room image from database metadata', () => {
    expect(roomImageFallback('OVR-STE', 'Suite')).toMatch(/room_ocean_suite/);
    expect(roomImageFallback('TIMBER', 'Chalet')).toMatch(/room_timber_chalet/);
    expect(roomImageFallback('GDN-DLX', 'Deluxe')).toMatch(/room_boutique_deluxe/);
  });
});
