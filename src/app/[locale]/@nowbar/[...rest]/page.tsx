// Every page below the locale other than the homepage renders no bar. Without
// this, a soft navigation from the homepage keeps the slot's last page mounted,
// because `default.tsx` renders only on a hard load.
export default function NoBar() {
  return null;
}
