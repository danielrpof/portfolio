'use client';

import { useEffect } from 'react';

// Busy-waits on the main thread after hydration so Total Blocking Time fails.
export function Stall() {
  useEffect(() => {
    const end = Date.now() + 1500;
    while (Date.now() < end) {
      // spin
    }
  }, []);
  return null;
}
