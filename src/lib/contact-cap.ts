import type { Sender } from './contact-send';
import { testSender } from './contact-senders';

export type SendCap = { tryTake(): boolean };

// A sliding log of accepted takes. A take expires once a full window has passed
// since it was recorded, and a refusal is not recorded, so being refused never
// extends the wait.
export function createSendCap({
  max,
  windowMs,
  now = Date.now,
}: {
  max: number;
  windowMs: number;
  now?: () => number;
}): SendCap {
  let taken: number[] = [];
  return {
    tryTake() {
      const current = now();
      taken = taken.filter((time) => time > current - windowMs);
      if (taken.length >= max) return false;
      taken.push(current);
      return true;
    },
  };
}

export const SEND_CAP_MAX = 20;
export const SEND_CAP_WINDOW_MS = 60 * 60 * 1000;

// Each server instance counts on its own, and the count resets when the
// instance is recycled. The platform rate limit is the first layer; this is the
// backstop that keeps the email quota for real visitors.
export const sendCap: SendCap = createSendCap({
  max: SEND_CAP_MAX,
  windowMs: SEND_CAP_WINDOW_MS,
});

const unlimited: SendCap = { tryTake: () => true };

// The test sender sends nothing, so it never spends a slot. The end-to-end
// suites submit many more messages than the cap allows against one server, and
// only attempts to reach the email provider are counted.
export function capFor(sender: Sender): SendCap {
  return sender === testSender ? unlimited : sendCap;
}
