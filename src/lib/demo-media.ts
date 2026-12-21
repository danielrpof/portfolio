export type DemoSource = {
  src: string;
  type: 'video/mp4' | 'video/webm';
};

export type DemoMediaData = {
  placeholder: boolean;
  sources: readonly DemoSource[];
  poster: { src: string; width: number; height: number };
  screenshots: readonly {
    key: 'watchlist' | 'history';
    src: string;
    width: number;
    height: number;
  }[];
};

// The single place for the demo media: every component and test reads its
// paths and the stand-in flag from here. The real recordings live outside
// `public/placeholders/`. List the MP4 first, then the WebM, so a browser that
// plays H.264 picks the MP4 and the others fall through to the WebM.
export const demoMedia = {
  placeholder: true,
  sources: [{ src: '/placeholders/demo.webm', type: 'video/webm' }],
  poster: { src: '/placeholders/poster.png', width: 1200, height: 675 },
  screenshots: [
    {
      key: 'watchlist',
      src: '/placeholders/watchlist.png',
      width: 800,
      height: 600,
    },
    {
      key: 'history',
      src: '/placeholders/history.png',
      width: 800,
      height: 600,
    },
  ],
} as const satisfies DemoMediaData;
