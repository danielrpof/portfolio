// @vitest-environment node
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ensureFonts,
  FONT_MANIFEST,
  type FontManifest,
} from '../scripts/fetch-fonts.mts';

// Synthetic bytes: the tests never need the licensed font files.
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const BYTES_A = Buffer.from('synthetic font bytes A');
const BYTES_B = Buffer.from('synthetic font bytes B, a little longer');
const manifest: FontManifest = {
  repo: 'example-owner/example-fonts',
  files: [
    { name: 'A.woff2', sha256: sha(BYTES_A) },
    { name: 'B.woff2', sha256: sha(BYTES_B) },
  ],
};
const TOKEN = 'ghp_synthetic-token-value-1234567890';

let root: string;
let outDir: string;
let localDir: string;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'fetch-fonts-'));
  outDir = path.join(root, 'out');
  localDir = path.join(root, 'kit');
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

async function seedLocal(a = BYTES_A, b = BYTES_B) {
  const deep = path.join(localDir, 'Kit', 'Fonts', 'WEB');
  await fs.mkdir(path.join(deep, 'fonts'), { recursive: true });
  await fs.writeFile(path.join(deep, 'A.woff2'), a);
  await fs.writeFile(path.join(deep, 'fonts', 'B.woff2'), b);
}

const bodyOf = (bytes: Buffer) => new Uint8Array(bytes);

describe('ensureFonts', () => {
  it('keeps valid files already in the output folder and never fetches', async () => {
    await fs.mkdir(outDir, { recursive: true });
    await fs.writeFile(path.join(outDir, 'A.woff2'), BYTES_A);
    await fs.writeFile(path.join(outDir, 'B.woff2'), BYTES_B);
    const fetchImpl = vi.fn();

    const first = await ensureFonts({
      manifest,
      outDir,
      token: TOKEN,
      fetchImpl,
    });
    const second = await ensureFonts({
      manifest,
      outDir,
      token: TOKEN,
      fetchImpl,
    });

    expect(first.map((r) => r.source)).toEqual(['cached', 'cached']);
    expect(second.map((r) => r.source)).toEqual(['cached', 'cached']);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('copies from a local folder found two levels deep', async () => {
    await seedLocal();

    const result = await ensureFonts({ manifest, outDir, localDir });

    expect(result).toEqual([
      { name: 'A.woff2', source: 'local' },
      { name: 'B.woff2', source: 'local' },
    ]);
    expect(await fs.readFile(path.join(outDir, 'A.woff2'))).toEqual(BYTES_A);
    expect(await fs.readFile(path.join(outDir, 'B.woff2'))).toEqual(BYTES_B);
  });

  it('replaces a truncated existing file from the local folder', async () => {
    await seedLocal();
    await fs.mkdir(outDir, { recursive: true });
    await fs.writeFile(path.join(outDir, 'A.woff2'), BYTES_A.subarray(0, 5));

    const result = await ensureFonts({ manifest, outDir, localDir });

    expect(result[0]).toEqual({ name: 'A.woff2', source: 'local' });
    expect(sha(await fs.readFile(path.join(outDir, 'A.woff2')))).toBe(
      manifest.files[0]?.sha256,
    );
  });

  it('rejects bytes with the wrong sha256 and leaves no file or temp leftover', async () => {
    await seedLocal(Buffer.from('tampered bytes'), BYTES_B);

    await expect(ensureFonts({ manifest, outDir, localDir })).rejects.toThrow(
      /sha256 mismatch/,
    );

    const left = await fs.readdir(outDir).catch(() => []);
    expect(left).toEqual([]);
  });

  it('names both variables when no source is available', async () => {
    const error = await ensureFonts({ manifest, outDir }).catch(
      (e: Error) => e,
    );

    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message).toContain('FONTS_LOCAL_DIR');
    expect(message).toContain('FONTS_REPO_TOKEN');
    expect(message).toContain(
      'docs/adr/0002-fonts-fetched-from-a-private-repo.md',
    );
  });

  it('downloads with the token, raw Accept header and API version header', async () => {
    const calls: { url: string; headers: Record<string, string> }[] = [];
    const bytesByName: Record<string, Buffer> = {
      'A.woff2': BYTES_A,
      'B.woff2': BYTES_B,
    };
    const fetchImpl = (async (
      input: string | URL | Request,
      init?: RequestInit,
    ) => {
      const url = String(input);
      calls.push({ url, headers: init?.headers as Record<string, string> });
      const name = url.split('/').pop() ?? '';
      return new Response(bodyOf(bytesByName[name] ?? Buffer.alloc(0)), {
        status: 200,
      });
    }) as typeof fetch;

    const result = await ensureFonts({
      manifest,
      outDir,
      token: TOKEN,
      fetchImpl,
    });

    expect(result.map((r) => r.source)).toEqual(['fetched', 'fetched']);
    expect(calls.map((c) => c.url)).toEqual([
      'https://api.github.com/repos/example-owner/example-fonts/contents/A.woff2',
      'https://api.github.com/repos/example-owner/example-fonts/contents/B.woff2',
    ]);
    for (const call of calls) {
      expect(call.headers).toEqual({
        Accept: 'application/vnd.github.raw+json',
        Authorization: `Bearer ${TOKEN}`,
        'X-GitHub-Api-Version': '2022-11-28',
      });
    }
    expect(await fs.readFile(path.join(outDir, 'A.woff2'))).toEqual(BYTES_A);
    expect(await fs.readFile(path.join(outDir, 'B.woff2'))).toEqual(BYTES_B);
  });

  it('reports the file name and status on HTTP 404 without leaking the token', async () => {
    const fetchImpl = (async () =>
      new Response('Not Found', { status: 404 })) as unknown as typeof fetch;

    const error = await ensureFonts({
      manifest,
      outDir,
      token: TOKEN,
      fetchImpl,
    }).catch((e: Error) => e);

    const message = (error as Error).message;
    expect(message).toContain('A.woff2');
    expect(message).toContain('404');
    expect(message).not.toContain(TOKEN);
  });

  it('survives two parallel runs on one output folder', async () => {
    await seedLocal();

    const [one, two] = await Promise.all([
      ensureFonts({ manifest, outDir, localDir }),
      ensureFonts({ manifest, outDir, localDir }),
    ]);

    expect(one).toHaveLength(2);
    expect(two).toHaveLength(2);
    for (const file of manifest.files) {
      expect(sha(await fs.readFile(path.join(outDir, file.name)))).toBe(
        file.sha256,
      );
    }
    const entries = await fs.readdir(outDir);
    expect(entries.filter((e) => e.endsWith('.tmp'))).toEqual([]);
  });
});

describe('FONT_MANIFEST', () => {
  it('pins exactly the official files', () => {
    expect(FONT_MANIFEST.repo).toBe('danielrpof/portfolio-fonts');
    expect(FONT_MANIFEST.files).toEqual([
      {
        name: 'Chillax-Semibold.woff2',
        sha256:
          '16cc2b75ef71f81aa3cd47792a8d349719c335a91e8787eb229aea5de279740a',
      },
      {
        name: 'Satoshi-Variable.woff2',
        sha256:
          'e739aff9b4d02c264341d6d4872edcda28e79373aeda936f659566a1cd3eb47f',
      },
      {
        name: 'Chillax-Semibold.ttf',
        sha256:
          'ea44f4823df8f4c1929127cf8f2f2a8aae824302cec582b8a19c5eb37c517f62',
      },
    ]);
  });
});
