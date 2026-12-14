// The rule behind the launch guard, kept free of imports so the guard test and
// anything else can load it as is. While the site is not launched there is
// nothing to report. Once it is, every placeholder flag must be cleared and no
// launch blocker may remain; the returned text names what is left to do.
export function launchProblems({
  launched,
  placeholderFlags,
  blockers,
}: {
  launched: boolean;
  placeholderFlags: readonly boolean[];
  blockers: readonly string[];
}): string[] {
  if (!launched) return [];
  const problems: string[] = [];
  if (placeholderFlags.some(Boolean)) {
    problems.push('A data placeholder flag is still true.');
  }
  problems.push(...blockers);
  return problems;
}
