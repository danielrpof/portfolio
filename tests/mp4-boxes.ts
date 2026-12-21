// A small reader for the boxes of an MP4 file: enough to know the picture size,
// the length and the frame rate of the video track without a media library and
// without a browser (the test browser cannot decode H.264, so the file itself
// is the only thing there is to read).

export type Mp4Info = {
  width: number;
  height: number;
  durationSeconds: number;
  // The video track's timescale divided by the sample delta that covers the
  // most samples.
  frameRate: number;
  // The fraction of samples with that delta: 1 for a constant frame rate.
  frameRateShare: number;
};

export const MAX_VIDEO_BYTES = 8 * 1024 * 1024;
export const MAX_VIDEO_SECONDS = 60;
export const TARGET_FRAME_RATE = 30;

type Box = { type: string; start: number; end: number; payload: number };

export class Mp4BoxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'Mp4BoxError';
  }
}

// The boxes laid end to end between two offsets. A size of 1 means a 64-bit
// size follows the type; a size of 0 means the box runs to the end.
function boxesIn(buffer: Buffer, from: number, to: number): Box[] {
  const boxes: Box[] = [];
  let offset = from;
  while (offset + 8 <= to) {
    let size = buffer.readUInt32BE(offset);
    const type = buffer.toString('latin1', offset + 4, offset + 8);
    let header = 8;
    if (size === 1) {
      size = Number(buffer.readBigUInt64BE(offset + 8));
      header = 16;
    } else if (size === 0) {
      size = to - offset;
    }
    if (size < header || offset + size > to) {
      throw new Mp4BoxError(`box "${type}" at ${offset} has a bad size`);
    }
    boxes.push({
      type,
      start: offset,
      end: offset + size,
      payload: offset + header,
    });
    offset += size;
  }
  return boxes;
}

function child(buffer: Buffer, parent: Box, type: string): Box {
  const found = boxesIn(buffer, parent.payload, parent.end).find(
    (box) => box.type === type,
  );
  if (!found) throw new Mp4BoxError(`box "${type}" is missing`);
  return found;
}

function readUInt64(buffer: Buffer, offset: number): number {
  return Number(buffer.readBigUInt64BE(offset));
}

// The video track is the one whose track header has a non-zero picture size.
// The width and the height are the last two 16.16 fixed point values.
function tkhdSize(
  buffer: Buffer,
  tkhd: Box,
): { width: number; height: number } {
  return {
    width: buffer.readUInt32BE(tkhd.end - 8) / 65536,
    height: buffer.readUInt32BE(tkhd.end - 4) / 65536,
  };
}

function mdhdTimescale(buffer: Buffer, mdhd: Box): number {
  const version = buffer.readUInt8(mdhd.payload);
  // After the 4 version-and-flags bytes come the creation and modification
  // times (4 bytes each in version 0, 8 in version 1), then the timescale.
  return buffer.readUInt32BE(mdhd.payload + (version === 1 ? 20 : 12));
}

function sttsEntries(
  buffer: Buffer,
  stts: Box,
): { count: number; delta: number }[] {
  const entryCount = buffer.readUInt32BE(stts.payload + 4);
  const entries: { count: number; delta: number }[] = [];
  for (let i = 0; i < entryCount; i += 1) {
    const at = stts.payload + 8 + i * 8;
    if (at + 8 > stts.end) throw new Mp4BoxError('box "stts" is cut short');
    entries.push({
      count: buffer.readUInt32BE(at),
      delta: buffer.readUInt32BE(at + 4),
    });
  }
  return entries;
}

export function readMp4Info(buffer: Buffer): Mp4Info {
  const top = boxesIn(buffer, 0, buffer.length);
  const moov = top.find((box) => box.type === 'moov');
  if (!moov) throw new Mp4BoxError('box "moov" is missing');

  const mvhd = child(buffer, moov, 'mvhd');
  const mvhdVersion = buffer.readUInt8(mvhd.payload);
  const movieScale = buffer.readUInt32BE(
    mvhd.payload + (mvhdVersion === 1 ? 20 : 12),
  );
  const movieDuration =
    mvhdVersion === 1
      ? readUInt64(buffer, mvhd.payload + 24)
      : buffer.readUInt32BE(mvhd.payload + 16);
  if (movieScale === 0) throw new Mp4BoxError('box "mvhd" has no timescale');

  const tracks = boxesIn(buffer, moov.payload, moov.end).filter(
    (box) => box.type === 'trak',
  );
  for (const trak of tracks) {
    const { width, height } = tkhdSize(buffer, child(buffer, trak, 'tkhd'));
    if (width === 0 || height === 0) continue;

    const mdia = child(buffer, trak, 'mdia');
    const timescale = mdhdTimescale(buffer, child(buffer, mdia, 'mdhd'));
    const stbl = child(buffer, child(buffer, mdia, 'minf'), 'stbl');
    const entries = sttsEntries(buffer, child(buffer, stbl, 'stts'));

    const total = entries.reduce((sum, entry) => sum + entry.count, 0);
    // The delta that covers the most samples wins.
    const byDelta = new Map<number, number>();
    for (const { count, delta } of entries) {
      byDelta.set(delta, (byDelta.get(delta) ?? 0) + count);
    }
    let bestDelta = 0;
    let bestCount = 0;
    for (const [delta, count] of byDelta) {
      if (count > bestCount) {
        bestDelta = delta;
        bestCount = count;
      }
    }
    if (total === 0 || bestDelta === 0) {
      throw new Mp4BoxError('box "stts" holds no samples');
    }

    return {
      width,
      height,
      durationSeconds: movieDuration / movieScale,
      frameRate: timescale / bestDelta,
      frameRateShare: bestCount / total,
    };
  }
  throw new Mp4BoxError('no video track found');
}

export function withinSizeLimit(bytes: number): boolean {
  return bytes <= MAX_VIDEO_BYTES;
}

// Strictly under: a clip of exactly the limit is too long.
export function underDurationLimit(seconds: number): boolean {
  return seconds < MAX_VIDEO_SECONDS;
}

export function atThirtyFps(info: {
  frameRate: number;
  frameRateShare: number;
}): boolean {
  return (
    Math.abs(info.frameRate - TARGET_FRAME_RATE) <= 0.01 &&
    info.frameRateShare >= 0.99
  );
}
