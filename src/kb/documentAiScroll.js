/**
 * Scroll a document Ask AI conversation pane so the latest turn sits
 * fully above the composer.
 *
 * Do not use `querySelector('.answer-block:last-of-type')`: each turn wraps
 * its question and answer in a parent, so every answer is `:last-of-type`
 * in its own parent and `querySelector` returns the first turn. Combined
 * with `scrollIntoView({block:'start'})`, that left follow-up answers
 * behind the input. Scrolling the pane itself to its end matches the
 * manual "scroll to bottom" path that already reveals the latest turn
 * (padding under the last answer clears the absolutely positioned input).
 */
export function scrollDocumentAiToLatestTurn(root) {
  if (!root) return 0;
  const maxScroll = Math.max(0, root.scrollHeight - root.clientHeight);
  root.scrollTop = maxScroll;
  return root.scrollTop;
}
