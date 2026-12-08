/** Personal-library destination tree helpers for Agent cards. */

export function personalSpacesForUser(state, userId, lockSpaceId = '') {
  const spaces = (state.spaces || []).filter((space) => (
    space.kind === 'personal'
    && !space.deletedAt
    && (space.ownerId === userId || space.responsibleId === userId)
  ));
  if (!lockSpaceId) return spaces;
  return spaces.filter((space) => space.id === lockSpaceId);
}

export function folderChildren(state, spaceId, parentId = '') {
  return (state.nodes || [])
    .filter((node) => (
      node.spaceId === spaceId
      && !node.deletedAt
      && node.type === 'folder'
      && (node.parentId || '') === (parentId || '')
    ))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh'));
}

export function destinationPathLabel(state, spaceId, parentId = '') {
  const space = (state.spaces || []).find((item) => item.id === spaceId);
  const parts = [space?.name || '个人知识库'];
  let current = parentId ? (state.nodes || []).find((node) => node.id === parentId) : null;
  const trail = [];
  const seen = new Set();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    trail.unshift(current.name);
    current = current.parentId
      ? (state.nodes || []).find((node) => node.id === current.parentId)
      : null;
  }
  if (!trail.length) parts.push('全部');
  else parts.push(...trail);
  return parts.join(' / ');
}

export function defaultDestination(state, userId, knowledge = []) {
  const personal = personalSpacesForUser(state, userId);
  const cited = (knowledge || []).find((item) => item.type === 'library' && personal.some((space) => space.id === item.id));
  const spaceId = cited?.id || personal.find((space) => space.id === 'space-personal')?.id || personal[0]?.id || 'space-personal';
  return {
    spaceId,
    parentId: '',
    pathLabel: destinationPathLabel(state, spaceId, ''),
  };
}

export function isDescendantFolder(state, ancestorId, maybeChildId) {
  if (!ancestorId || !maybeChildId) return false;
  if (ancestorId === maybeChildId) return true;
  const seen = new Set();
  let current = (state.nodes || []).find((node) => node.id === maybeChildId);
  while (current && !seen.has(current.id)) {
    if (current.id === ancestorId) return true;
    seen.add(current.id);
    current = current.parentId
      ? (state.nodes || []).find((node) => node.id === current.parentId)
      : null;
  }
  return false;
}

export function destinationBlockedReason(state, { spaceId, parentId }, blockedIds = []) {
  if (!spaceId) return '请选择目标位置';
  const space = (state.spaces || []).find((item) => item.id === spaceId && !item.deletedAt);
  if (!space || space.kind !== 'personal') return '只能选择个人知识库';
  if (parentId) {
    const folder = (state.nodes || []).find((node) => node.id === parentId && !node.deletedAt);
    if (!folder || folder.type !== 'folder' || folder.spaceId !== spaceId) return '所选文件夹已失效，请重新选择';
    for (const id of blockedIds) {
      if (id === parentId || isDescendantFolder(state, id, parentId)) {
        return '不能移动到自身或子文件夹';
      }
    }
  }
  return '';
}

export function ensureDemoFolderSeed(state) {
  const meeting = state.nodes.find((node) => node.id === 'folder-meetings' && !node.deletedAt);
  if (!meeting) return state;
  if (state.nodes.some((node) => node.id === 'folder-meetings-weekly' && !node.deletedAt)) return state;
  const child = {
    ...meeting,
    id: 'folder-meetings-weekly',
    parentId: meeting.id,
    name: '周会附件',
    body: '',
    type: 'folder',
    format: undefined,
  };
  return { ...state, nodes: [...state.nodes, child] };
}
