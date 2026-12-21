// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contactLaunchBlockers } from '../src/lib/contact-env.ts';
import { SENDER_ADDRESS } from '../src/lib/contact-senders.ts';
import { deluxeNotification } from '../src/lib/deluxe-notification.ts';
import { demoMedia } from '../src/lib/demo-media.ts';
import { signedOff as signedOffEn } from '../src/content/en/case-study.tsx';
import { signedOff as signedOffEs } from '../src/content/es/case-study.tsx';
import {
  domainBlockers,
  draftContentBlockers,
  launchProblems,
  uiStringBlockers,
} from '../src/lib/launch-guard.ts';
import { siteConfig } from '../src/lib/site-config.ts';
import { canonicalHash } from '../src/lib/ui-signoff.ts';

// Placeholders that live in data, not in the page markup, so the page scan
// cannot see them. Each needs a flag; add new ones here.
const dataPlaceholderFlags: boolean[] = [
  siteConfig.placeholderCv,
  deluxeNotification.placeholder,
  demoMedia.placeholder,
];

// An integration that is not yet proven to work is a launch blocker but not a
// placeholder: nothing on the page is a stand-in, so it has its own list. The
// verified address is widened to a plain string or null (as `launched` is below)
// so TypeScript does not treat the comparison with the sender as a constant one.
const verified: string | null = siteConfig.contactSenderVerified;
// The case study copy counts as a blocker until each language is signed off.
// Both flags are widened to boolean, as `launched` is below.
const enSignedOff: boolean = signedOffEn;
const esSignedOff: boolean = signedOffEs;
// The UI strings are signed off per language as a hash of the parsed message
// file, recomputed here on every run, so an edit after sign-off blocks launch
// again. The recorded hashes are widened to string or null, as the flags are.
const readMessages = (locale: 'en' | 'es'): unknown =>
  JSON.parse(readFileSync(`src/messages/${locale}.json`, 'utf8'));
const messageHashes = {
  en: canonicalHash(readMessages('en')),
  es: canonicalHash(readMessages('es')),
};
const uiStringsSignedOff: { en: string | null; es: string | null } =
  siteConfig.uiStringsSignedOff;
const blockers = [
  ...contactLaunchBlockers({ verified, sender: SENDER_ADDRESS }),
  ...draftContentBlockers({ en: enSignedOff, es: esSignedOff }),
  ...uiStringBlockers({
    hashes: messageHashes,
    signedOff: uiStringsSignedOff,
  }),
  ...domainBlockers({ siteUrl: siteConfig.siteUrl, sender: SENDER_ADDRESS }),
];

// While the launch switch is off this passes by design. When it flips, any flag
// still true fails the run, and the failure names what is left. Set
// LAUNCH_DRY_RUN=1 to list what would still block a launch, without flipping
// the switch.
const launched: boolean =
  siteConfig.launched || process.env.LAUNCH_DRY_RUN === '1';

describe('data placeholder flags', () => {
  it('lists at least one flag, every one a boolean', () => {
    expect(dataPlaceholderFlags.length).toBeGreaterThan(0);
    for (const flag of dataPlaceholderFlags) {
      expect(typeof flag).toBe('boolean');
    }
  });

  it('are all cleared once the site is launched', () => {
    expect(
      launchProblems({
        launched,
        placeholderFlags: dataPlaceholderFlags,
        blockers: [],
      }),
    ).toEqual([]);
  });

  it('would fail a launch while a flag is still true', () => {
    const problems = (isLaunched: boolean, flags: boolean[]) =>
      launchProblems({
        launched: isLaunched,
        placeholderFlags: flags,
        blockers: [],
      });

    expect(problems(true, [false, true])).toHaveLength(1);
    expect(problems(true, [false, false])).toEqual([]);
    expect(problems(false, [true, true])).toEqual([]);
  });
});

describe('launch blockers', () => {
  it('are all non-empty text', () => {
    for (const blocker of blockers) {
      expect(typeof blocker).toBe('string');
      expect(blocker.length).toBeGreaterThan(0);
    }
  });

  // The failure prints the blocker text, so it names what is left to do.
  it('are all cleared once the site is launched', () => {
    expect(
      launchProblems({ launched, placeholderFlags: [], blockers }),
    ).toEqual([]);
  });

  it('would fail a launch while a blocker remains, and name it', () => {
    const blocker = 'Confirm a real delivery.';

    expect(
      launchProblems({
        launched: true,
        placeholderFlags: [],
        blockers: [blocker],
      }),
    ).toEqual([blocker]);
    expect(
      launchProblems({
        launched: false,
        placeholderFlags: [],
        blockers: [blocker],
      }),
    ).toEqual([]);
  });
});

describe('draft content blockers', () => {
  it('names each language that is not signed off', () => {
    const both = draftContentBlockers({ en: false, es: false });
    expect(both).toHaveLength(2);
    expect(both[0]).toMatch(/English/);
    expect(both[1]).toMatch(/Spanish/);
    for (const blocker of both) expect(blocker.length).toBeGreaterThan(0);

    const onlyEs = draftContentBlockers({ en: true, es: false });
    expect(onlyEs).toHaveLength(1);
    expect(onlyEs[0]).toMatch(/Spanish/);

    const onlyEn = draftContentBlockers({ en: false, es: true });
    expect(onlyEn).toHaveLength(1);
    expect(onlyEn[0]).toMatch(/English/);
  });

  it('returns nothing once both languages are signed off', () => {
    expect(draftContentBlockers({ en: true, es: true })).toEqual([]);
  });

  it('fails a launched build while either language is a draft', () => {
    for (const flags of [
      { en: false, es: true },
      { en: true, es: false },
      { en: false, es: false },
    ]) {
      expect(
        launchProblems({
          launched: true,
          placeholderFlags: [],
          blockers: draftContentBlockers(flags),
        }).length,
      ).toBeGreaterThan(0);
    }
    expect(
      launchProblems({
        launched: true,
        placeholderFlags: [],
        blockers: draftContentBlockers({ en: true, es: true }),
      }),
    ).toEqual([]);
  });
});

describe('UI string blockers', () => {
  const hashes = { en: 'a', es: 'b' };

  it('names a language whose sign-off is missing', () => {
    const result = uiStringBlockers({
      hashes,
      signedOff: { en: null, es: 'b' },
    });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatch(/English/);
    expect(result[0]).toMatch(/not signed off/);
  });

  it('names a language whose messages changed after sign-off', () => {
    const result = uiStringBlockers({
      hashes,
      signedOff: { en: 'a', es: 'old' },
    });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatch(/Spanish/);
    expect(result[0]).toMatch(/changed after sign-off/);
  });

  it('reports English first, then Spanish', () => {
    const result = uiStringBlockers({
      hashes,
      signedOff: { en: 'x', es: 'y' },
    });
    expect(result).toHaveLength(2);
    expect(result[0]).toMatch(/English/);
    expect(result[1]).toMatch(/Spanish/);
  });

  it('returns nothing while both recorded hashes match', () => {
    expect(uiStringBlockers({ hashes, signedOff: hashes })).toEqual([]);
  });

  it('never lets an empty message file be signed off by accident', () => {
    for (const locale of ['en', 'es'] as const) {
      const messages = readMessages(locale) as Record<string, unknown>;
      expect(Object.keys(messages).length).toBeGreaterThan(0);
    }
  });

  it('fails a launched build while a language is not signed off', () => {
    expect(
      launchProblems({
        launched: true,
        placeholderFlags: [],
        blockers: uiStringBlockers({
          hashes,
          signedOff: { en: null, es: null },
        }),
      }).length,
    ).toBeGreaterThan(0);
  });
});

describe('domain blockers', () => {
  const ok = {
    siteUrl: 'https://example.com',
    sender: 'contact@send.example.com',
  };

  it('passes the custom apex domain with its send. sender', () => {
    expect(domainBlockers(ok)).toEqual([]);
  });

  it('blocks a vercel.app address', () => {
    const result = domainBlockers({
      siteUrl: 'https://portfolio-x.vercel.app',
      sender: 'contact@send.portfolio-x.vercel.app',
    });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatch(/vercel\.app address/);
  });

  it('blocks a www host and says the apex domain is canonical', () => {
    const result = domainBlockers({
      siteUrl: 'https://www.example.com',
      sender: 'contact@send.www.example.com',
    });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatch(/apex/);
  });

  it('blocks a sender that is not on send. plus the host', () => {
    for (const sender of [
      'onboarding@resend.dev',
      'contact@send.example.com.evil.test',
      'contact@example.com',
      'contact@send.other.com',
      'no-at-sign',
    ]) {
      const result = domainBlockers({ ...ok, sender });
      expect(result, sender).toHaveLength(1);
      expect(result[0]).toMatch(/not on send\./);
    }
  });

  it('compares the sender domain case-insensitively', () => {
    expect(
      domainBlockers({ ...ok, sender: 'contact@SEND.Example.COM' }),
    ).toEqual([]);
  });

  it('blocks a site URL that is not https', () => {
    const result = domainBlockers({ ...ok, siteUrl: 'http://example.com' });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatch(/https/);
  });

  it('blocks an empty or unparsable site URL, never passing it', () => {
    for (const siteUrl of ['', 'not a url', '   ']) {
      expect(
        domainBlockers({ ...ok, siteUrl }).length,
        siteUrl,
      ).toBeGreaterThan(0);
    }
  });

  it('rejects only a host that ends in .vercel.app', () => {
    expect(
      domainBlockers({
        siteUrl: 'https://vercel.app.example.com',
        sender: 'contact@send.vercel.app.example.com',
      }),
    ).toEqual([]);
  });

  // The sender domain is derived from the site domain, never configured
  // separately: this goes red the moment the two can drift apart.
  it('accepts exactly the send. sender for any apex https host', () => {
    for (const host of [
      'example.com',
      'daniel-restrepo.dev',
      'a.co',
      'my-site.example.org',
    ]) {
      expect(
        domainBlockers({
          siteUrl: `https://${host}`,
          sender: `contact@send.${host}`,
        }),
        host,
      ).toEqual([]);
      expect(
        domainBlockers({
          siteUrl: `https://${host}`,
          sender: `contact@send.${host}.evil.test`,
        }).length,
        host,
      ).toBeGreaterThan(0);
    }
  });

  it('fails a launched build on a vercel.app site URL', () => {
    expect(
      launchProblems({
        launched: true,
        placeholderFlags: [],
        blockers: domainBlockers({
          siteUrl: 'https://portfolio-x.vercel.app',
          sender: SENDER_ADDRESS,
        }),
      }).length,
    ).toBeGreaterThan(0);
  });
});
