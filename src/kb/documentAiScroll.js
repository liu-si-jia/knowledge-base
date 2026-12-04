/**
 * Scroll a document Ask AI conversation pane so the latest turn sits
 * fully above the composer dock (filename tag + input).
 *
 * Do not use `querySelector('.answer-block:last-of-type')`: each turn wraps
 * its question and answer in a parent, so every answer is `:last-of-type`
 * in its own parent and `querySelector` returns the first turn. Combined
 * with `scrollIntoView({block:'start'})`, that left follow-up answers
 * behind the input.
 *
 * Padding under the last answer must be at least the measured overlap
 * between the scroll pane and the absolutely positioned dock, plus a
 * 12px gap, so scrolling to the end actually reveals the reply.
 */

export const DOCUMENT_AI_REPLY_GAP = 12;

function boxOf(node) {
  try {
    if (node && typeof node.getBoundingClientRect === 'function') return node.getBoundingClientRect();
  } catch { /* jsdom Range-like stubs may not implement it */ }
  return null;
}

export function documentAiClearancePadding(root, dock, gap = DOCUMENT_AI_REPLY_GAP) {
  if (!root) return 0;
  const safeGap = Number.isFinite(gap) ? gap : DOCUMENT_AI_REPLY_GAP;
  const rootBox = boxOf(root);
  const dockBox = boxOf(dock);
  if (rootBox && dockBox) {
    return Math.max(0, Math.ceil(rootBox.bottom - dockBox.top + safeGap));
  }
  const dockHeight = dock?.offsetHeight || 0;
  const dockBottom = 16;
  return Math.ceil(dockHeight + dockBottom + safeGap);
}

export function applyDocumentAiDockClearance(root, dock, gap = DOCUMENT_AI_REPLY_GAP) {
  if (!root) return 0;
  const padding = documentAiClearancePadding(root, dock, gap);
  if (root.style) {
    root.style.paddingBottom = `${padding}px`;
    root.style.setProperty?.('--document-ai-dock-clearance', `${padding}px`);
  }
  return padding;
}

export function latestDocumentAiRevealTarget(root) {
  if (!root?.querySelectorAll) return null;
  const turns = root.querySelectorAll('.document-ai-turn');
  const latest = turns[turns.length - 1];
  if (!latest) return null;
  return latest.querySelector('.kb-citations') || latest.querySelector('.document-ai-reply-body') || latest.querySelector('.document-ai-steps') || latest;
}

export function scrollDocumentAiToLatestTurn(root, options = {}) {
  if (!root) return 0;
  const gap = options.gap ?? DOCUMENT_AI_REPLY_GAP;
  const dock = options.dock;
  if (dock || options.applyClearance) applyDocumentAiDockClearance(root, dock, gap);
  const maxScroll = Math.max(0, root.scrollHeight - root.clientHeight);
  const target = options.target || (options.revealLatest === false ? null : latestDocumentAiRevealTarget(root));
  const rootBox = boxOf(root);
  const dockBox = boxOf(dock);
  const targetBox = boxOf(target);
  if (targetBox && (dockBox || rootBox)) {
    const obstructionTop = dockBox ? Math.min(dockBox.top, rootBox?.bottom ?? dockBox.top) : rootBox.bottom;
    const needed = targetBox.bottom + gap - obstructionTop;
    if (needed > 0) {
      root.scrollTop = Math.min(maxScroll, (root.scrollTop || 0) + needed);
    }
    return root.scrollTop || 0;
  }
  root.scrollTop = maxScroll;
  return root.scrollTop;
}
