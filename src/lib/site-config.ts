export type SiteConfig = {
  // The production origin, without a trailing slash. This is the only place the
  // site URL lives: a custom domain later changes only this value.
  siteUrl: string;
  repoUrl: string;
  // The single launch switch: while false, every page asks search engines not
  // to index it. The launch phase flips it to true.
  launched: boolean;
  social: {
    github: string;
    linkedin: string;
  };
  // Placeholder CV files until launch; filenames stay stable so only the files change.
  cv: {
    en: string;
    es: string;
  };
  // True while the CV files are stand-ins. The CV links carry a placeholder
  // marker for as long as it is, and the launch guard fails a launch on it.
  placeholderCv: boolean;
  // The sender address that a real message from the production site was
  // confirmed to arrive from, or null. The launch guard fails while it differs
  // from the address in code, so changing the sender re-blocks launch until a
  // delivery from the new sender is confirmed.
  contactSenderVerified: string | null;
};

export const siteConfig = {
  siteUrl: 'https://portfolio-wine-alpha-55.vercel.app',
  repoUrl: 'https://github.com/danielrpof/portfolio',
  launched: false,
  social: {
    github: 'https://github.com/danielrpof',
    linkedin: 'https://www.linkedin.com/in/daniel-restrepo-f',
  },
  cv: {
    en: '/cv/daniel-restrepo-cv-en.pdf',
    es: '/cv/daniel-restrepo-cv-es.pdf',
  },
  placeholderCv: true,
  contactSenderVerified: 'onboarding@resend.dev',
} as const satisfies SiteConfig;
