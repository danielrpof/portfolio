// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { contactLaunchBlockers } from '../src/lib/contact-env.ts';
import { SENDER_ADDRESS } from '../src/lib/contact-senders.ts';
import { deluxeNotification } from '../src/lib/deluxe-notification.ts';
import { launchProblems } from '../src/lib/launch-guard.ts';
import { siteConfig } from '../src/lib/site-config.ts';

// Placeholders that live in data, not in the page markup, so the page scan
// cannot see them. Each needs a flag; add new ones here.
const dataPlaceholderFlags: boolean[] = [
  siteConfig.placeholderCv,
  deluxeNotification.placeholder,
];

// An integration that is not yet proven to work is a launch blocker but not a
// placeholder: nothing on the page is a stand-in, so it has its own list. The
// verified address is widened to a plain string or null (as `launched` is below)
// so TypeScript does not treat the comparison with the sender as a constant one.
const verified: string | null = siteConfig.contactSenderVerified;
const blockers = contactLaunchBlockers({ verified, sender: SENDER_ADDRESS });

// While the launch switch is off this passes by design. When it flips, any flag
// still true fails the run, and the failure names what is left.
const launched: boolean = siteConfig.launched;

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
