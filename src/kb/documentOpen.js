import { contentView, safeFolderTrail } from './access.js';

export function folderSpaceHash(state, node, userId) {
  const origin = contentView(state, node, userId);
  return `/space/${node.spaceId}?view=${origin}&folder=${node.id}`;
}

export function documentPageHash(state, node, userId) {
  const origin = contentView(state, node, userId);
  const library = state.spaces.find((space) => space.id === node?.spaceId);
  const trail = safeFolderTrail(state, library?.id, userId, origin, node?.parentId);
  return `/doc/${node.id}?view=${origin}${trail.length ? `&folder=${trail.at(-1)}` : ''}`;
}

export function previewHashUrl(hash) {
  const base = window.location.href.split('#')[0];
  const path = hash.startsWith('/') ? hash : `/${hash}`;
  return `${base}#${path}`;
}

/**
 * Open a stored file on the same preview origin in a new tab.
 * Folders stay in the current page. The current tab is not navigated for files,
 * even if the browser blocks the new tab.
 */
export function openStoredContent(state, id, userId, {
  go,
  openWindow = (url, target) => window.open(url, target),
  onBlocked,
} = {}) {
  const node = state.nodes.find((item) => item.id === id);
  if (node?.type === 'folder') {
    go(folderSpaceHash(state, node, userId));
    return { kind: 'folder' };
  }
  const url = previewHashUrl(documentPageHash(state, node, userId));
  // Do not pass 'noopener' as a window.open feature: Chromium then returns
  // null even when the tab actually opened, which falsely triggered the
  // blocked-popup notice. Sever opener after a successful open instead.
  const tab = openWindow(url, '_blank');
  if (!tab) {
    onBlocked?.(url);
    return { kind: 'file', url, opened: false };
  }
  try { tab.opener = null; } catch { /* ignore environments that freeze opener */ }
  return { kind: 'file', url, opened: true };
}
