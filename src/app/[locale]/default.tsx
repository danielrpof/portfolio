import { notFound } from 'next/navigation';

// The nowbar slot's catch-all matches every path under a locale, including the
// preview image route, so the children slot needs an answer for those paths
// too. The only path with no page that this slot can see is one that does not
// exist, so it is a 404.
export default function Default() {
  notFound();
}
