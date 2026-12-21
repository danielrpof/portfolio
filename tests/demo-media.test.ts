// @vitest-environment node
import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { demoMedia } from '../src/lib/demo-media.ts';
import {
  atThirtyFps,
  readMp4Info,
  underDurationLimit,
  withinSizeLimit,
} from './mp4-boxes.ts';

// Synthetic MP4 boxes: just enough structure for the reader.
const u32 = (value: number) => {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(value);
  return bytes;
};
const u64 = (value: number) => {
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64BE(BigInt(value));
  return bytes;
};
const box = (type: string, ...payload: Buffer[]) => {
  const body = Buffer.concat(payload);
  return Buffer.concat([
    u32(8 + body.length),
    Buffer.from(type, 'latin1'),
    body,
  ]);
};

const ftyp = () => box('ftyp', Buffer.from('isom', 'latin1'), u32(0));

function mvhd(version: 0 | 1, timescale: number, duration: number) {
  return version === 0
    ? box(
        'mvhd',
        u32(0),
        u32(0),
        u32(0),
        u32(timescale),
        u32(duration),
        Buffer.alloc(80),
      )
    : box(
        'mvhd',
        u32(0x01000000),
        u64(0),
        u64(0),
        u32(timescale),
        u64(duration),
        Buffer.alloc(80),
      );
}

function tkhd(width: number, height: number) {
  return box(
    'tkhd',
    u32(0),
    Buffer.alloc(72),
    u32(width * 65536),
    u32(height * 65536),
  );
}

function mdhd(version: 0 | 1, timescale: number) {
  return version === 0
    ? box('mdhd', u32(0), u32(0), u32(0), u32(timescale), u32(0), u32(0))
    : box(
        'mdhd',
        u32(0x01000000),
        u64(0),
        u64(0),
        u32(timescale),
        u64(0),
        u32(0),
      );
}

function stts(entries: [count: number, delta: number][]) {
  return box(
    'stts',
    u32(0),
    u32(entries.length),
    ...entries.flatMap(([count, delta]) => [u32(count), u32(delta)]),
  );
}

type Track = {
  width: number;
  height: number;
  timescale?: number;
  mdhdVersion?: 0 | 1;
  samples?: [number, number][];
};

function trak({
  width,
  height,
  timescale = 15360,
  mdhdVersion = 0,
  samples = [[900, 512]],
}: Track) {
  return box(
    'trak',
    tkhd(width, height),
    box(
      'mdia',
      mdhd(mdhdVersion, timescale),
      box('minf', box('stbl', stts(samples))),
    ),
  );
}

function mp4(
  options: {
    version?: 0 | 1;
    timescale?: number;
    duration?: number;
    tracks?: Track[];
  } = {},
) {
  const {
    version = 0,
    timescale = 1000,
    duration = 59000,
    tracks = [{ width: 1280, height: 720 }],
  } = options;
  return Buffer.concat([
    ftyp(),
    box('moov', mvhd(version, timescale, duration), ...tracks.map(trak)),
  ]);
}

describe('readMp4Info', () => {
  it('reads the size and the length from the track and movie headers', () => {
    const info = readMp4Info(mp4());
    expect(info.width).toBe(1280);
    expect(info.height).toBe(720);
    expect(info.durationSeconds).toBe(59);
  });

  it('reads a version 1 movie header with a 64-bit duration', () => {
    const info = readMp4Info(mp4({ version: 1, duration: 59000 }));
    expect(info).toMatchObject({
      width: 1280,
      height: 720,
      durationSeconds: 59,
    });
  });

  it('skips a track with no picture, such as audio', () => {
    const info = readMp4Info(
      mp4({
        tracks: [
          { width: 0, height: 0 },
          { width: 1280, height: 720 },
        ],
      }),
    );
    expect(info.width).toBe(1280);
  });

  it('measures a constant 30 fps from the media header and the sample deltas', () => {
    const info = readMp4Info(mp4());
    expect(info.frameRate).toBe(30);
    expect(info.frameRateShare).toBe(1);
  });

  it('reads a version 1 media header the same way', () => {
    const info = readMp4Info(
      mp4({ tracks: [{ width: 1280, height: 720, mdhdVersion: 1 }] }),
    );
    expect(info.frameRate).toBe(30);
    expect(info.frameRateShare).toBe(1);
  });

  it('lets a short last frame pass', () => {
    const info = readMp4Info(
      mp4({
        tracks: [
          {
            width: 1280,
            height: 720,
            samples: [
              [899, 512],
              [1, 256],
            ],
          },
        ],
      }),
    );
    expect(info.frameRate).toBe(30);
    expect(info.frameRateShare).toBeCloseTo(899 / 900, 10);
    expect(atThirtyFps(info)).toBe(true);
  });

  it('reports a variable frame rate as a low share', () => {
    const info = readMp4Info(
      mp4({
        tracks: [
          {
            width: 1280,
            height: 720,
            samples: [
              [450, 512],
              [450, 256],
            ],
          },
        ],
      }),
    );
    expect(info.frameRateShare).toBe(0.5);
    expect(atThirtyFps(info)).toBe(false);
  });

  it('throws a named error when a box is missing', () => {
    expect(() => readMp4Info(ftyp())).toThrow(/moov/);
    expect(() =>
      readMp4Info(Buffer.concat([ftyp(), box('moov', mvhd(0, 1000, 1000))])),
    ).toThrow(/no video track/);
    expect(() =>
      readMp4Info(
        Buffer.concat([
          ftyp(),
          box('moov', trak({ width: 1280, height: 720 })),
        ]),
      ),
    ).toThrow(/mvhd/);
  });
});

describe('the limits', () => {
  it('passes exactly 8 MiB and fails one byte more', () => {
    expect(withinSizeLimit(8 * 1024 * 1024)).toBe(true);
    expect(withinSizeLimit(8 * 1024 * 1024 + 1)).toBe(false);
  });

  it('needs a duration strictly under 60 seconds', () => {
    expect(underDurationLimit(60)).toBe(false);
    expect(underDurationLimit(59.99)).toBe(true);
  });

  it('accepts only a steady 30 fps', () => {
    expect(atThirtyFps({ frameRate: 30, frameRateShare: 1 })).toBe(true);
    expect(atThirtyFps({ frameRate: 29.97, frameRateShare: 1 })).toBe(false);
    expect(atThirtyFps({ frameRate: 25, frameRateShare: 1 })).toBe(false);
    expect(atThirtyFps({ frameRate: 60, frameRateShare: 1 })).toBe(false);
    expect(atThirtyFps({ frameRate: 30, frameRateShare: 0.5 })).toBe(false);
  });
});

// The magic bytes of each type the module can name.
const MAGIC = {
  'video/mp4': { offset: 4, bytes: '66747970' },
  'video/webm': { offset: 0, bytes: '1a45dfa3' },
  'image/png': { offset: 0, bytes: '89504e470d0a1a0a' },
} as const;

type Named = { src: string; type: keyof typeof MAGIC };

const files: Named[] = [
  ...demoMedia.sources.map(({ src, type }) => ({ src, type })),
  { src: demoMedia.poster.src, type: 'image/png' as const },
  ...demoMedia.screenshots.map(({ src }) => ({
    src,
    type: 'image/png' as const,
  })),
];

const publicFile = (src: string) => new URL(`../public${src}`, import.meta.url);

describe('the demo media module', () => {
  it('names at least one video source', () => {
    expect(demoMedia.sources.length).toBeGreaterThan(0);
  });

  it.each(files)(
    'has $src as a non-empty file of its type',
    ({ src, type }) => {
      const url = publicFile(src);
      expect(statSync(url).size).toBeGreaterThan(0);
      const { offset, bytes } = MAGIC[type];
      const head = readFileSync(url).subarray(
        offset,
        offset + bytes.length / 2,
      );
      expect(head.toString('hex')).toBe(bytes);
    },
  );

  it.each(demoMedia.sources.map((source) => [source.src, source]))(
    'keeps %s at 8 MiB or less',
    (_src, source) => {
      expect(withinSizeLimit(statSync(publicFile(source.src)).size)).toBe(true);
    },
  );

  // These start guarding the moment the flag turns false.
  const real: boolean = demoMedia.placeholder;
  const sources: readonly Named[] = demoMedia.sources;

  it.runIf(!real)('lists the MP4 first and then the WebM', () => {
    expect(sources.map(({ type }) => type)).toEqual([
      'video/mp4',
      'video/webm',
    ]);
  });

  it.runIf(!real)('keeps every path out of the stand-in folder', () => {
    for (const { src } of files) {
      expect(src.startsWith('/placeholders/')).toBe(false);
    }
  });

  it.runIf(!real)(
    'has an MP4 at 1280x720, under 60 seconds, at a steady 30 fps',
    () => {
      const mp4Source = sources.find(({ type }) => type === 'video/mp4');
      expect(mp4Source).toBeDefined();
      const info = readMp4Info(readFileSync(publicFile(mp4Source?.src ?? '')));
      expect(info.width).toBe(1280);
      expect(info.height).toBe(720);
      expect(underDurationLimit(info.durationSeconds)).toBe(true);
      expect(atThirtyFps(info)).toBe(true);
    },
  );
});
