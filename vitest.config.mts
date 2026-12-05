import react from '@vitejs/plugin-react';
import tsconfigPaths from 'vite-tsconfig-paths';
import { defineConfig } from 'vitest/config';

// Unit and component tests only. End-to-end specs live in e2e/ and run under
// Playwright, so they are excluded here. passWithNoTests is deliberately unset:
// an empty match must fail the run.
export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}'],
    exclude: ['e2e/**', 'node_modules/**'],
    // jsdom stubs for IntersectionObserver, ResizeObserver, matchMedia and rAF.
    setupFiles: ['tests/setup.ts'],
    // next-intl deep-imports next/server and next/navigation without file
    // extensions, which Node's ESM resolver rejects; Vite must process it.
    server: { deps: { inline: ['next-intl'] } },
  },
});
