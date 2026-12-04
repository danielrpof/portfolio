export type SiteConfig = {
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
  repoUrl: 'https://github.com/danielrpof/portfolio',
  launched: false,
  social: {
    github: 'https://github.com/danielrpof',
    linkedin: 'https://www.linkedin.com/in/daniel-restrepo-f',
  },
} as const satisfies SiteConfig;
