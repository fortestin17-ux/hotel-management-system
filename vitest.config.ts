import { defineConfig } from 'vitest/config';

/**
 * Test runner configuration.
 *
 * The @vitejs/plugin-react plugin is deliberately NOT registered here: vitest
 * bundles its own (rollup-based) copy of Vite while the project builds with
 * Vite 8 (rolldown), and mixing the two Plugin types fails `tsc --noEmit`.
 * Vitest transforms .ts/.tsx with esbuild using the tsconfig `jsx` setting, so
 * the plugin is not needed for tests.
 */
export default defineConfig({
  esbuild: {
    jsx: 'automatic'
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    restoreMocks: true,
    // Tests run against the local store. A developer's real Supabase keys in .env.local must not
    // switch the store tests into database mode.
    env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' }
  }
});
