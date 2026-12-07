// Shared CSS timing helpers for the stylesheet tests: split shorthand values,
// read the design tokens and resolve time expressions into milliseconds.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseCss } from './css-parse';

// Vitest runs from the repo root; import.meta.url is not a file URL under jsdom.
const tokensCss = readFileSync(
  path.join(process.cwd(), 'src/app/tokens.css'),
  'utf8',
);

// Splits on a separator that sits outside parentheses.
export function splitTopLevel(value: string, separator: ',' | ' '): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of value) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    const isSeparator =
      depth === 0 && (separator === ',' ? char === ',' : /\s/.test(char));
    if (isSeparator) {
      if (current.trim() !== '') parts.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  if (current.trim() !== '') parts.push(current.trim());
  return parts;
}

export function tokenValues(): Map<string, string> {
  const tokens = new Map<string, string>();
  parseCss(tokensCss).walkRules(':root', (rule) => {
    if (rule.parent?.type !== 'root') return;
    rule.walkDecls(/^--/, (decl) => {
      tokens.set(decl.prop, decl.value);
    });
  });
  return tokens;
}

// Resolves var(), calc() and min() into milliseconds for the delay and
// duration expressions the stylesheets use; anything else throws.
export function evaluateMs(expression: string, index: number): number {
  const tokens = tokenValues();
  let text = expression;
  for (let pass = 0; pass < 10 && /var\(/.test(text); pass += 1) {
    text = text.replace(
      /var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*))?\)/g,
      (_match, name: string, fallback?: string) => {
        if (name === '--i') return String(index);
        const value = tokens.get(name) ?? fallback;
        if (value === undefined) throw new Error(`Unresolved ${name}`);
        return value;
      },
    );
  }
  text = text
    .replace(/(\d+(?:\.\d+)?)ms/g, '$1')
    .replace(/(\d+(?:\.\d+)?)s\b/g, (_m, n: string) => String(Number(n) * 1000))
    .replace(/\bcalc\(/g, '(')
    .replace(/\bmin\(/g, 'Math.min(');
  if (!/^[\d\s+\-*/().,]*(?:Math\.min[\d\s+\-*/().,]*)*$/.test(text)) {
    throw new Error(`Unsupported expression: ${text}`);
  }
  return new Function(`return (${text});`)() as number;
}
