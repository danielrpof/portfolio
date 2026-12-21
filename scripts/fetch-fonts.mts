// Obtains the two licensed font files the site self-hosts.
//
// Why this exists: the font licence allows self-hosting on our own website but
// forbids making the files available through a public repository or server, so
// they are not committed here. They live in a private repository and are
// fetched before every build (see docs/adr/0002-fonts-fetched-from-a-private-repo.md).
//
// Sources, in order of precedence, per file:
//   1. a file already in the output folder whose sha256 matches the manifest
//   2. FONTS_LOCAL_DIR: a local folder searched recursively for the file name
//   3. FONTS_REPO_TOKEN: a read-only token for the private repository
//   4. otherwise the build stops with a message naming both variables
//
// Files are verified against the sha256 pinned below and are never modified,
// subset or converted.

import { createHash, randomBytes } from 'node:crypto';
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';

export type FontFile = { name: string; sha256: string };
export type FontManifest = { repo: string; files: FontFile[] };
export type FontSource = 'cached' | 'local' | 'fetched';

export const FONT_MANIFEST: FontManifest = {
  repo: 'danielrpof/portfolio-fonts',
  files: [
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
    // The unmodified static Semibold TrueType file from the same download. The
    // link preview image reads it at build time, because next/og accepts TTF,
    // OTF and WOFF but not WOFF2. It is never served or copied under public/.
    {
      name: 'Chillax-Semibold.ttf',
      sha256:
        'ea44f4823df8f4c1929127cf8f2f2a8aae824302cec582b8a19c5eb37c517f62',
    },
  ],
};

export type EnsureFontsOptions = {
  manifest?: FontManifest;
  outDir: string;
  localDir?: string;
  token?: string;
  fetchImpl?: typeof fetch;
};

const sha256Of = (bytes: Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex');

async function readIfExists(file: string): Promise<Buffer | undefined> {
  try {
    return await readFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

async function findInDir(
  dir: string,
  name: string,
): Promise<Buffer | undefined> {
  let entries: string[];
  try {
    entries = await readdir(dir, { recursive: true });
  } catch {
    return undefined;
  }
  const match = entries.find((entry) => path.basename(entry) === name);
  return match === undefined ? undefined : readFile(path.join(dir, match));
}

// Error strings are built from the file name and HTTP status only, never from
// the request or its headers, so the token cannot leak into logs.
async function download(
  repo: string,
  name: string,
  token: string,
  fetchImpl: typeof fetch,
): Promise<Buffer> {
  const response = await fetchImpl(
    `https://api.github.com/repos/${repo}/contents/${name}`,
    {
      headers: {
        Accept: 'application/vnd.github.raw+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
    },
  );
  if (!response.ok) {
    throw new Error(
      `fonts: download failed for ${name} (HTTP ${response.status})`,
    );
  }
  return Buffer.from(await response.arrayBuffer());
}

async function writeAtomically(outDir: string, name: string, bytes: Buffer) {
  await mkdir(outDir, { recursive: true });
  const tmp = path.join(
    outDir,
    `.${name}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`,
  );
  const finalPath = path.join(outDir, name);
  try {
    await writeFile(tmp, bytes);
    await rename(tmp, finalPath);
  } catch (error) {
    await rm(tmp, { force: true });
    // On Windows a rename onto a file that a parallel run is replacing can
    // fail with EPERM. If the final file is already valid, that run won.
    const present = await readIfExists(finalPath).catch(() => undefined);
    if (present !== undefined && sha256Of(present) === sha256Of(bytes)) return;
    throw error;
  }
}

export async function ensureFonts(
  options: EnsureFontsOptions,
): Promise<{ name: string; source: FontSource }[]> {
  const {
    manifest = FONT_MANIFEST,
    outDir,
    localDir,
    token,
    fetchImpl = fetch,
  } = options;

  const results: { name: string; source: FontSource }[] = [];

  for (const { name, sha256 } of manifest.files) {
    const existing = await readIfExists(path.join(outDir, name));
    if (existing !== undefined && sha256Of(existing) === sha256) {
      results.push({ name, source: 'cached' });
      continue;
    }

    let bytes: Buffer | undefined;
    let source: FontSource;

    if (localDir) bytes = await findInDir(localDir, name);
    if (bytes !== undefined) {
      source = 'local';
    } else if (token) {
      bytes = await download(manifest.repo, name, token, fetchImpl);
      source = 'fetched';
    } else {
      throw new Error(
        `fonts: ${name} is missing. Set FONTS_LOCAL_DIR to a folder that holds the font files, ` +
          'or FONTS_REPO_TOKEN to a read-only token for the private fonts repository. ' +
          'See docs/adr/0002-fonts-fetched-from-a-private-repo.md.',
      );
    }

    if (sha256Of(bytes) !== sha256) {
      throw new Error(`fonts: sha256 mismatch for ${name}`);
    }
    await writeAtomically(outDir, name, bytes);
    results.push({ name, source });
  }

  return results;
}

async function main() {
  try {
    const results = await ensureFonts({
      outDir: 'src/fonts',
      localDir: process.env.FONTS_LOCAL_DIR,
      token: process.env.FONTS_REPO_TOKEN,
    });
    for (const { name, source } of results) {
      console.log(`fonts: ${name} (${source})`);
    }
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}

if (import.meta.filename === path.resolve(process.argv[1] ?? '')) {
  await main();
}
