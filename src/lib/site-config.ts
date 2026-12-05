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
};

export const siteConfig = {
  siteUrl: 'https://portfolio-wine-alpha-55.vercel.app',
  repoUrl: 'https://github.com/danielrpof/portfolio',
  launched: false,
  social: {
    github: 'https://github.com/danielrpof',
    linkedin: 'https://www.linkedin.com/in/daniel-restrepo-f',
  },
} as const satisfies SiteConfig;
