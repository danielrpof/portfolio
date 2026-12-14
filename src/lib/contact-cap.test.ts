// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  capFor,
  createSendCap,
  SEND_CAP_MAX,
  SEND_CAP_WINDOW_MS,
  sendCap,
} from './contact-cap';
import { resendSender, testSender } from './contact-senders';

function clockedCap(max = 3, windowMs = 1000) {
  let time = 0;
  const cap = createSendCap({ max, windowMs, now: () => time });
  return {
    cap,
    at(next: number) {
      time = next;
    },
  };
}

describe('createSendCap', () => {
  it('allows max takes at the same instant and refuses the next', () => {
    const { cap } = clockedCap();
    expect([cap.tryTake(), cap.tryTake(), cap.tryTake()]).toEqual([
      true,
      true,
      true,
    ]);
    expect(cap.tryTake()).toBe(false);
  });

  it('allows the first take of an empty history', () => {
    expect(clockedCap(1).cap.tryTake()).toBe(true);
  });

  it('counts a take at t until t + windowMs, and frees it at t + windowMs', () => {
    const { cap, at } = clockedCap(1, 1000);
    expect(cap.tryTake()).toBe(true);
    at(999);
    expect(cap.tryTake()).toBe(false);
    at(1000);
    expect(cap.tryTake()).toBe(true);
  });

  it('does not record a refusal, so a refusal never extends the window', () => {
    const { cap, at } = clockedCap(3, 1000);
    for (let i = 0; i < 3; i += 1) cap.tryTake();
    at(500);
    expect(cap.tryTake()).toBe(false);
    at(1000);
    expect([cap.tryTake(), cap.tryTake(), cap.tryTake()]).toEqual([
      true,
      true,
      true,
    ]);
    expect(cap.tryTake()).toBe(false);
  });

  it('expires accepted takes oldest first', () => {
    const { cap, at } = clockedCap(2, 1000);
    expect(cap.tryTake()).toBe(true);
    at(400);
    expect(cap.tryTake()).toBe(true);
    at(999);
    expect(cap.tryTake()).toBe(false);
    at(1000);
    expect(cap.tryTake()).toBe(true);
    expect(cap.tryTake()).toBe(false);
    at(1400);
    expect(cap.tryTake()).toBe(true);
  });
});

describe('the shared cap', () => {
  it('allows 20 sends per rolling hour', () => {
    expect(SEND_CAP_MAX).toBe(20);
    expect(SEND_CAP_WINDOW_MS).toBe(3_600_000);
  });
});

describe('capFor', () => {
  it('never refuses the test sender and leaves the shared cap untouched', () => {
    const cap = capFor(testSender);
    for (let i = 0; i < SEND_CAP_MAX + 5; i += 1) {
      expect(cap.tryTake()).toBe(true);
    }
    for (let i = 0; i < SEND_CAP_MAX; i += 1) {
      expect(sendCap.tryTake()).toBe(true);
    }
    expect(sendCap.tryTake()).toBe(false);
  });

  it('gives every other sender the shared cap itself', () => {
    expect(capFor(resendSender({}))).toBe(sendCap);
  });
});
