import { NowViewingBar } from '@/components/NowViewingBar/NowViewingBar';

// Matches the homepage route only, so the bar stays a homepage component.
export default async function NowBarSlot() {
  return <NowViewingBar />;
}
