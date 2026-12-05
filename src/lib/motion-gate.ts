// The pre-paint motion gate, shared by the section entrances and the Phase 3
// intro. Content must never be stuck hidden: the hidden pre-entrance state only
// exists while `data-motion` is on <html>, and this gate removes the attribute
// after the failsafe unless a client component announced itself with
// `data-motion-ready`.

export const MOTION_FAILSAFE_MS = 3000;
export const MOTION_ATTR = 'data-motion';
export const MOTION_READY_ATTR = 'data-motion-ready';

// A plain string, never `fn.toString()`: minification rewrites function source.
// It runs inline in <head>, before first paint. The only interpolated value is
// the numeric failsafe constant; nothing from a request or message reaches it.
export const MOTION_GATE = `(function(){try{var d=document.documentElement;if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;d.setAttribute('${MOTION_ATTR}','');setTimeout(function(){if(!d.hasAttribute('${MOTION_READY_ATTR}'))d.removeAttribute('${MOTION_ATTR}')},${MOTION_FAILSAFE_MS})}catch(e){}})();`;
