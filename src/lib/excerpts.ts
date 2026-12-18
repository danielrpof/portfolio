// Verbatim lines from files at their pinned commits, quoted on the case study
// page. The proof-link checker compares every stored line with the file at the
// pin, so an edit here must match that file exactly. Plain TypeScript with
// relative imports only, so the Node checker can import it. Lines are plain
// strings, never template literals: they hold shell substitutions, quotes and
// backslashes.
import type { ProofTargetId } from './proof-links.ts';

export type Excerpt = {
  // A 'blob' target: the file the lines come from.
  target: ProofTargetId;
  // The 1-based number of the first line in the file at the pin.
  startLine: number;
  lines: readonly string[];
  // 0-based indices into `lines` of the emphasised lines (one region).
  emphasis: readonly number[];
};

export const excerpts = {
  // The deploy job's guard step: line 846 is the comparison that refuses any
  // plan other than an empty one or one in-place update of the app.
  deployGuard: {
    target: 'ciPipeline',
    startLine: 837,
    lines: [
      '      - name: "Guard: only the Container App image may change"',
      '        run: |',
      '          set -euo pipefail',
      '          CHANGES="$(terraform show -json tfplan | jq -c \'[(.resource_changes // [])[] | select(.change.actions != ["no-op"]) | {address, actions: .change.actions}]\')"',
      '          if [ -z "$CHANGES" ] || [ "$CHANGES" = "[]" ]; then',
      '            echo "::notice::plan has no changes"',
      '          else',
      '            jq -r \'.[] | "\\(.address) \\(.actions | join(","))"\' <<<"$CHANGES"',
      '          fi',
      '          OK="$(jq \'. == [] or . == [{"address": "azurerm_container_app.main", "actions": ["update"]}]\' <<<"$CHANGES" || true)"',
      '          if [ "$OK" != "true" ]; then',
      '            echo "::error::apply refused: the plan changes more than the Container App image"',
      '            exit 1',
      '          fi',
    ],
    emphasis: [9],
  },
} as const satisfies Record<string, Excerpt>;
