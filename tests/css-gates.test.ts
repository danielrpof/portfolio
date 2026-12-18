// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { parseCss } from './css-parse';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const srcDir = path.join(repoRoot, 'src');
const tokensFile = path.join(srcDir, 'app', 'tokens.css');
const configFile = path.join(repoRoot, 'stylelint.config.mjs');

const PALETTE = [
  '--bg',
  '--surface',
  '--line',
  '--head',
  '--text',
  '--muted',
  '--hi',
];
const RUNTIME_PROPERTIES = new Set([
  '--font-head',
  '--font-body',
  '--i',
  '--s',
]);
const COMPOSITOR_ONLY = new Set(['transform', 'opacity']);

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.css'))
    .map((file) => path.join(dir, file));
}

const allCssFiles = cssFiles(srcDir);

async function lintCode(code: string, codeFilename: string) {
  const { errored, results } = await stylelint.lint({
    code,
    codeFilename,
    configFile,
  });
  return {
    errored,
    rules: results[0].warnings.map((warning) => warning.rule),
  };
}

const moduleFile = path.join(srcDir, 'app', 'probe.module.css');

// Splits a declaration value on commas that sit outside parentheses, so
// `cubic-bezier(0.2, 0.7, 0.2, 1)` stays in one piece.
function splitTopLevel(value: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of value) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (char === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  parts.push(current.trim());
  return parts.filter((part) => part !== '');
}

// Independent of Stylelint, so a disable comment cannot hide a violation.
export function compositorViolations(cssText: string): string[] {
  const found: string[] = [];
  parseCss(cssText).walk((node) => {
    if (node.type !== 'decl') return;
    const prop = node.prop.toLowerCase();
    const inKeyframes =
      node.parent?.parent?.type === 'atrule' &&
      /keyframes$/i.test((node.parent.parent as { name: string }).name);
    if (inKeyframes) {
      if (prop !== 'animation-timing-function' && !COMPOSITOR_ONLY.has(prop)) {
        found.push(`@keyframes ${prop}`);
      }
      return;
    }
    if (
      prop !== 'transition' &&
      prop !== 'transition-property' &&
      prop !== 'will-change'
    ) {
      return;
    }
    for (const part of splitTopLevel(node.value)) {
      const name = part.split(/\s+/)[0].toLowerCase();
      if (name !== 'none' && !COMPOSITOR_ONLY.has(name)) {
        found.push(`${prop}: ${name}`);
      }
    }
  });
  return found;
}

const HEX = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})(?![0-9a-f])/i;

// Hex literals that are not declarations of the single top-level :root block.
export function hexOutsideRootBlock(cssText: string): string[] {
  const found: string[] = [];
  parseCss(cssText).walkDecls((decl) => {
    if (!HEX.test(decl.value)) return;
    const parent = decl.parent;
    const inRootBlock =
      parent?.type === 'rule' &&
      (parent as { selector?: string }).selector === ':root' &&
      parent.parent?.type === 'root';
    if (!inRootBlock) found.push(`${decl.prop}: ${decl.value}`);
  });
  return found;
}

function declaredProperties(cssText: string): Set<string> {
  const declared = new Set<string>();
  parseCss(cssText).walkDecls(/^--/, (decl) => {
    declared.add(decl.prop);
  });
  return declared;
}

describe('stylelint gates bite on bad samples', () => {
  it('rejects a hex colour outside tokens.css', async () => {
    const result = await lintCode('.x {\n  color: #fff;\n}\n', moduleFile);
    expect(result.errored).toBe(true);
    expect(result.rules).toContain('color-no-hex');
  });

  it('accepts the same hex inside tokens.css', async () => {
    const result = await lintCode(':root {\n  --x: #fff;\n}\n', tokensFile);
    expect(result.rules).not.toContain('color-no-hex');
  });

  it('rejects a layout property in a transition', async () => {
    const result = await lintCode(
      '.x {\n  transition: width 1s;\n}\n',
      moduleFile,
    );
    expect(result.errored).toBe(true);
    expect(result.rules).toContain(
      'plugin/no-low-performance-animation-properties',
    );
  });

  it('rejects a layout property inside @keyframes', async () => {
    const result = await lintCode(
      '@keyframes slide-in {\n  from {\n    left: 0;\n  }\n\n  to {\n    left: 10px;\n  }\n}\n',
      moduleFile,
    );
    expect(result.errored).toBe(true);
    expect(result.rules).toContain(
      'plugin/no-low-performance-animation-properties',
    );
  });

  it('accepts compositor-only transitions', async () => {
    for (const code of [
      '.x {\n  transition: transform 1s, opacity 1s;\n}\n',
      '.x {\n  transition: none;\n}\n',
    ]) {
      const result = await lintCode(code, moduleFile);
      expect(result.rules).not.toContain(
        'plugin/no-low-performance-animation-properties',
      );
    }
  });

  it('rejects an unlisted media feature', async () => {
    const result = await lintCode(
      '@media (max-width: 600px) {\n  .x {\n    color: red;\n  }\n}\n',
      moduleFile,
    );
    expect(result.rules).toContain('media-feature-name-allowed-list');
  });

  it('rejects a breakpoint other than 860px', async () => {
    const result = await lintCode(
      '@media (min-width: 700px) {\n  .x {\n    color: red;\n  }\n}\n',
      moduleFile,
    );
    expect(result.rules).toContain('media-feature-name-value-allowed-list');
  });

  it('rejects range notation', async () => {
    const result = await lintCode(
      '@media (width >= 860px) {\n  .x {\n    color: red;\n  }\n}\n',
      moduleFile,
    );
    expect(result.rules).toContain('media-feature-range-notation');
  });

  it('accepts the four allowed media queries', async () => {
    for (const query of [
      '(min-width: 860px)',
      '(prefers-reduced-motion: reduce)',
      '(prefers-reduced-motion: no-preference)',
      '(hover: hover)',
    ]) {
      const result = await lintCode(
        `@media ${query} {\n  .x {\n    color: red;\n  }\n}\n`,
        moduleFile,
      );
      expect(result.errored, query).toBe(false);
    }
  });
});

describe('compositor-only backstop (independent of Stylelint)', () => {
  it('finds only transform and opacity across every src stylesheet', () => {
    expect(allCssFiles.length).toBeGreaterThan(0);
    for (const file of allCssFiles) {
      expect(compositorViolations(readFileSync(file, 'utf8')), file).toEqual(
        [],
      );
    }
  });

  it('rejects clip-path, all and layout properties the plugin misses', () => {
    expect(compositorViolations('.a { transition: clip-path 1s; }')).toEqual([
      'transition: clip-path',
    ]);
    expect(compositorViolations('.a { transition: all 1s; }')).toEqual([
      'transition: all',
    ]);
    expect(compositorViolations('.a { will-change: left; }')).toEqual([
      'will-change: left',
    ]);
    expect(compositorViolations('@keyframes k { from { left: 0; } }')).toEqual([
      '@keyframes left',
    ]);
  });

  it('ignores commas inside timing functions and accepts compositor lists', () => {
    expect(
      compositorViolations(
        '.a { transition: transform 1s cubic-bezier(0.2, 0.7, 0.2, 1), opacity 1s; }',
      ),
    ).toEqual([]);
    expect(
      compositorViolations(
        '@keyframes k { from { opacity: 0; animation-timing-function: linear; } }',
      ),
    ).toEqual([]);
  });
});

describe('container queries', () => {
  // The pipeline figure picks its drawing with the only container rule in the
  // site, so the choice stays in one place and no script decides it.
  const figureModule = path.join(
    srcDir,
    'components',
    'CaseStudy',
    'PipelineDiagram.module.css',
  );

  function containerRules(cssText: string): string[] {
    const found: string[] = [];
    parseCss(cssText).walkAtRules('container', (rule) => {
      found.push(rule.params.replace(/\s+/g, ' ').trim());
    });
    return found;
  }

  it('has exactly one @container rule across src, in the pipeline figure', () => {
    const found = allCssFiles.flatMap((file) =>
      containerRules(readFileSync(file, 'utf8')).map((params) => ({
        file: path.relative(repoRoot, file),
        params,
      })),
    );
    expect(found).toEqual([
      {
        file: path.relative(repoRoot, figureModule),
        params: 'fig (min-width: 40rem)',
      },
    ]);
  });

  it('finds container rules however they are spaced or nested', () => {
    expect(
      containerRules(
        '@media (min-width: 860px) { @container   a  (min-width: 1px) { .x { color: red; } } }',
      ),
    ).toEqual(['a (min-width: 1px)']);
    expect(containerRules('.x { color: red; }')).toEqual([]);
  });
});

describe('token discipline', () => {
  it('resolves every var(--name) to a declared property', () => {
    const tokens = declaredProperties(readFileSync(tokensFile, 'utf8'));
    for (const file of allCssFiles) {
      const text = readFileSync(file, 'utf8');
      const local = declaredProperties(text);
      parseCss(text).walkDecls((decl) => {
        for (const match of decl.value.matchAll(/var\(\s*(--[\w-]+)/g)) {
          const name = match[1];
          const known =
            tokens.has(name) || local.has(name) || RUNTIME_PROPERTIES.has(name);
          expect(known, `${path.relative(repoRoot, file)}: ${name}`).toBe(true);
        }
      });
    }
  });

  it('reports an undeclared token reference', () => {
    const tokens = declaredProperties(readFileSync(tokensFile, 'utf8'));
    expect(tokens.has('--no-such-token')).toBe(false);
  });

  it('lets only tokens.css declare palette properties', () => {
    for (const file of allCssFiles) {
      if (file === tokensFile) continue;
      const declared = declaredProperties(readFileSync(file, 'utf8'));
      for (const name of PALETTE) {
        expect(
          declared.has(name),
          `${path.relative(repoRoot, file)}: ${name}`,
        ).toBe(false);
      }
    }
  });

  it('keeps hex literals in tokens.css inside its :root block', () => {
    expect(hexOutsideRootBlock(readFileSync(tokensFile, 'utf8'))).toEqual([]);
  });

  it('flags hex declarations outside the top-level :root block', () => {
    const fixture =
      ':root { --x: #fff; } .a { color: #fff; } @media (min-width: 860px) { :root { --y: #000; } }';
    expect(hexOutsideRootBlock(fixture)).toEqual(['color: #fff', '--y: #000']);
  });
});
