// The pre-paint motion gate, shared by the section entrances and the hero's
// needle drop. Content must never be stuck hidden: the hidden pre-entrance
// state only exists while `data-motion` is on <html>, and this gate removes the
// attribute after the failsafe unless a client component announced itself with
// `data-motion-ready`.
//
// A second attribute, `data-needle-drop`, marks a first visit in this tab for
// the hero's needle drop. It is set only when motion is allowed and the tab has
// no record of the drop having played; storage that cannot be read counts as
// played, so the drop is skipped rather than replayed on every load. Only the
// hero's client piece removes it and records the play.

export const MOTION_FAILSAFE_MS = 3000;
export const MOTION_ATTR = 'data-motion';
export const MOTION_READY_ATTR = 'data-motion-ready';

export const NEEDLE_DROP_ATTR = 'data-needle-drop';
export const NEEDLE_DROP_FLAG = 'needle-drop-played';
// The last needle-drop animation ends at 2300ms. The backstop starts when the
// hero's effect runs in a visible tab, and the margin covers a first frame
// painted after that. Independent of the failsafe above.
export const NEEDLE_DROP_BACKSTOP_MS = 2800;

// A plain string, never `fn.toString()`: minification rewrites function source.
// It runs inline in <head>, before first paint. The only interpolated values
// are the module constants above; nothing from a request or message reaches it.
export const MOTION_GATE = `(function(){try{var d=document.documentElement;if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;d.setAttribute('${MOTION_ATTR}','');var f;try{f=sessionStorage.getItem('${NEEDLE_DROP_FLAG}')}catch(e){f='1'}if(!f)d.setAttribute('${NEEDLE_DROP_ATTR}','');setTimeout(function(){if(!d.hasAttribute('${MOTION_READY_ATTR}'))d.removeAttribute('${MOTION_ATTR}')},${MOTION_FAILSAFE_MS})}catch(e){}})();`;
