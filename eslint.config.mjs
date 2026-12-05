import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import prettier from 'eslint-config-prettier/flat';

// Lint project source only, so untracked local folders never affect the result.
const ignores = globalIgnores([
  '*/',
  '.*/',
  '!src/',
  '!tests/',
  '!e2e/',
  '!scripts/',
  'next-env.d.ts',
]);

export default defineConfig([ignores, ...nextVitals, ...nextTs, prettier]);
