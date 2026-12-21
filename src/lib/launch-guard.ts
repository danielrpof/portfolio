// The rule behind the launch guard, kept free of imports so the guard test and
// anything else can load it as is. While the site is not launched there is
// nothing to report. Once it is, every placeholder flag must be cleared and no
// launch blocker may remain; the returned text names what is left to do.
export function launchProblems({
  launched,
  placeholderFlags,
  blockers,
}: {
  launched: boolean;
  placeholderFlags: readonly boolean[];
  blockers: readonly string[];
}): string[] {
  if (!launched) return [];
  const problems: string[] = [];
  if (placeholderFlags.some(Boolean)) {
    problems.push('A data placeholder flag is still true.');
  }
  problems.push(...blockers);
  return problems;
}

// The case study copy is Draft content until the owner signs it off, once per
// language. Each locale that is still a draft is one launch blocker, so a
// launched build cannot publish unreviewed text.
export function draftContentBlockers({
  en,
  es,
}: {
  en: boolean;
  es: boolean;
}): string[] {
  const blockers: string[] = [];
  if (!en) {
    blockers.push(
      'The English case study is Draft content until its copy is signed off.',
    );
  }
  if (!es) {
    blockers.push(
      'The Spanish case study is Draft content until its copy is signed off.',
    );
  }
  return blockers;
}

// The owner signs off each language's UI strings by recording the hash of its
// parsed message file in the site config. A language with no recorded hash, or
// one that no longer matches the current messages, is one launch blocker, so an
// edit after sign-off blocks launch again. English first, then Spanish.
export function uiStringBlockers({
  hashes,
  signedOff,
}: {
  hashes: { en: string; es: string };
  signedOff: { en: string | null; es: string | null };
}): string[] {
  const blockers: string[] = [];
  const languages = [
    ['en', 'English'],
    ['es', 'Spanish'],
  ] as const;
  for (const [locale, name] of languages) {
    const recorded = signedOff[locale];
    if (recorded === null) {
      blockers.push(`The ${name} UI strings are not signed off yet.`);
    } else if (recorded !== hashes[locale]) {
      blockers.push(
        `The ${name} UI strings changed after sign-off; review and sign off again.`,
      );
    }
  }
  return blockers;
}

// The site lives on its own apex domain over https, and the contact form sends
// from `send.` plus that same host. The sender domain is derived from the site
// domain, never configured separately, so the two cannot drift apart. An empty
// or unparsable site URL is a blocker, never a pass.
export function domainBlockers({
  siteUrl,
  sender,
}: {
  siteUrl: string;
  sender: string;
}): string[] {
  let url: URL;
  try {
    url = new URL(siteUrl);
  } catch {
    return [`The site URL "${siteUrl}" is empty or not a valid address.`];
  }

  const blockers: string[] = [];
  const host = url.hostname;
  if (url.protocol !== 'https:') {
    blockers.push(`The site URL ${siteUrl} must use https.`);
  }
  if (host.endsWith('.vercel.app')) {
    blockers.push(
      `The site URL ${siteUrl} is still a vercel.app address; launch needs the custom domain.`,
    );
  }
  if (host.startsWith('www.')) {
    blockers.push(
      `The site URL ${siteUrl} starts with www.; the apex domain is the canonical one.`,
    );
  }
  const senderDomain = sender.slice(sender.lastIndexOf('@') + 1).toLowerCase();
  if (!sender.includes('@') || senderDomain !== `send.${host}`) {
    blockers.push(
      `The sender ${sender} is not on send.${host}; the form must send from the site's own domain.`,
    );
  }
  return blockers;
}
