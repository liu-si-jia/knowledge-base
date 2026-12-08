import { deleteContent, restoreContent, contentTree, originalPosition } from './access.js';
import { createContent, renameContent, validateContentName } from './contentCreation.js';
import { relocateContent, duplicateName } from './contentOperations.js';
import { createLibrary } from './libraryCreation.js';
import { deleteLibrary } from './libraryLifecycle.js';
import { setFavorite } from './fileActions.js';
import { toggleNodePin } from './personalization.js';
import { PROTECTED_REVIEW_DOC_IDS, REVIEW_LIBRARY_ID } from './agentToolCatalog.js';

import { PERSONAL_ID } from './agentPlanner.js';

function now() {
  return new Date().toISOString();
}

function assertPersonalSpace(state, spaceId, userId) {
  const space = state.spaces.find((item) => item.id === spaceId && !item.deletedAt);
  if (!space || space.kind !== 'personal') throw Error('只能在个人知识库中操作');
  if ((space.ownerId || space.responsibleId) !== userId && space.responsibleId !== userId && space.ownerId !== userId) {
    throw Error('只能操作自己的个人知识库');
  }
  return space;
}

export function applyAgentAction(state, userId, payload) {
  if (!payload || !payload.type) throw Error('缺少操作');
  switch (payload.type) {
    case 'create-doc': {
      assertPersonalSpace(state, payload.spaceId, userId);
      const created = createContent(state, {
        spaceId: payload.spaceId,
        parentId: payload.parentId || '',
        format: payload.format || 'doc',
        name: payload.name,
      }, userId);
      let next = created.state;
      if (payload.body) {
        next = { ...next, nodes: next.nodes.map((node) => (node.id === created.node.id ? { ...node, body: payload.body } : node)) };
      }
      return { state: next, node: created.node, message: `已创建「${payload.name}」` };
    }
    case 'create-folder': {
      assertPersonalSpace(state, payload.spaceId, userId);
      const created = createContent(state, {
        spaceId: payload.spaceId,
        parentId: payload.parentId || '',
        format: 'folder',
        name: payload.name,
      }, userId);
      return { state: created.state, node: created.node, message: `已创建「${payload.name}」` };
    }
    case 'upload-files': {
      assertPersonalSpace(state, payload.spaceId, userId);
      const name = validateContentName(payload.name);
      if (state.nodes.some((n) => !n.deletedAt && n.spaceId === payload.spaceId && (n.parentId || '') === (payload.parentId || '') && n.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())) {
        throw Error('当前目录已有同名内容，请换一个名称');
      }
      const time = now();
      const node = {
        id: crypto.randomUUID(),
        spaceId: payload.spaceId,
        parentId: payload.parentId || '',
        type: 'doc',
        format: 'file',
        name,
        fileName: name,
        size: 248 * 1024,
        mime: 'application/pdf',
        body: '',
        ownerId: userId,
        creatorId: userId,
        responsibleId: userId,
        ownership: 'personal',
        inherit: true,
        permissionMode: 'inherit',
        localAccess: { subjects: [], visibility: 'private', grants: {} },
        inheritedExclusions: [],
        members: [],
        createdAt: time,
        updatedAt: time,
        deletedAt: '',
        favorite: false,
      };
      return {
        state: { ...state, nodes: [...state.nodes, node], recents: [node.id, ...(state.recents || []).filter((id) => id !== node.id)].slice(0, 30) },
        node,
        message: `已上传「${name}」`,
      };
    }
    case 'create-personal-library': {
      const result = createLibrary(state, { name: payload.name, description: payload.description || '', initializer: 'personal' }, userId);
      return { state: result.state, library: result.library, message: `已创建知识库「${result.library.name}」` };
    }
    case 'update-library': {
      assertPersonalSpace(state, payload.spaceId, userId);
      const spaces = state.spaces.map((space) => (
        space.id === payload.spaceId
          ? { ...space, description: payload.description, updatedAt: now() }
          : space
      ));
      return { state: { ...state, spaces }, message: '已更新知识库设置' };
    }
    case 'rename-node': {
      const name = validateContentName(payload.name);
      const next = renameContent(state, payload.nodeId, name, userId);
      return { state: next, message: `已重命名为「${name}」` };
    }
    case 'move-nodes': {
      assertPersonalSpace(state, payload.spaceId, userId);
      let next = state;
      const moved = [];
      for (const id of payload.nodeIds || []) {
        const node = next.nodes.find((item) => item.id === id && !item.deletedAt);
        if (!node) throw Error('部分内容已不存在');
        if (node.spaceId !== PERSONAL_ID && node.spaceId !== payload.spaceId) throw Error('只能操作个人知识库');
        const parentId = payload.parentId || '';
        if (parentId) {
          const folder = next.nodes.find((item) => item.id === parentId && item.type === 'folder' && !item.deletedAt);
          if (!folder) {
            // create folder by name if missing
            if (payload.parentName) {
              const existing = next.nodes.find((item) => item.spaceId === payload.spaceId && item.type === 'folder' && !item.deletedAt && item.name === payload.parentName);
              if (existing) {
                payload = { ...payload, parentId: existing.id };
              } else {
                const created = createContent(next, {
                  spaceId: payload.spaceId,
                  parentId: '',
                  format: 'folder',
                  name: payload.parentName,
                }, userId);
                next = created.state || created;
                const folderNode = (next.nodes || []).find((item) => item.name === payload.parentName && item.type === 'folder' && !item.deletedAt);
                payload = { ...payload, parentId: folderNode?.id || '' };
              }
            }
          }
        }
        const result = relocateContent(next, {
          id,
          mode: 'move',
          spaceId: payload.spaceId,
          parentId: payload.parentId || '',
          expectedSpaceId: node.spaceId,
          expectedParentId: node.parentId || '',
          expectedName: node.name,
        }, userId);
        next = result.state;
        moved.push(result.node);
      }
      return { state: next, nodes: moved, message: `已移动 ${moved.length} 项` };
    }
    case 'copy-nodes': {
      assertPersonalSpace(state, payload.spaceId, userId);
      let next = state;
      const copies = [];
      for (const id of payload.nodeIds || []) {
        const node = next.nodes.find((item) => item.id === id && !item.deletedAt);
        if (!node) throw Error('部分内容已不存在');
        const result = relocateContent(next, {
          id,
          mode: 'copy',
          spaceId: payload.spaceId,
          parentId: payload.parentId || '',
          name: duplicateName(next, node, payload.parentId || '', payload.spaceId),
          expectedSpaceId: node.spaceId,
          expectedParentId: node.parentId || '',
          expectedName: node.name,
        }, userId);
        next = result.state;
        copies.push(result.node);
      }
      return { state: next, nodes: copies, message: `已复制 ${copies.length} 项` };
    }
    case 'delete-nodes': {
      let next = state;
      const names = [];
      for (const id of payload.nodeIds || []) {
        const node = next.nodes.find((item) => item.id === id && !item.deletedAt);
        if (!node) throw Error('部分内容已不存在');
        if (PROTECTED_REVIEW_DOC_IDS.has(node.id) && node.id !== payload.allowReviewId) {
          throw Error(`「${node.name}」是原型评审说明，不能删除。如需回收站样例，请复制「示例文稿」后再删副本。`);
        }
        names.push(node.name);
        next = deleteContent(next, id, userId);
      }
      return { state: next, message: names.length === 1 ? `已删除「${names[0]}」` : `已删除 ${names.length} 项` };
    }
    case 'favorite': {
      const next = setFavorite(state, payload.nodeId, userId);
      return { state: next, message: '已更新收藏' };
    }
    case 'pin': {
      const next = toggleNodePin(state, userId, payload.nodeId);
      return { state: next, message: '已更新置顶' };
    }
    case 'accept-suggest-create':
    case 'confirm-archive': {
      const kind = payload.kind || (payload.targetNodeId ? 'into-file' : 'new-file');
      const body = String(payload.body || '');
      if (kind === 'into-file' || kind === 'content') {
        const node = state.nodes.find((item) => item.id === payload.targetNodeId && !item.deletedAt);
        if (!node) throw Error('要追加内容的文件已不存在');
        assertPersonalSpace(state, node.spaceId, userId);
        const nextBody = `${String(node.body || '').trim()}\n\n${body}`.trim();
        const nodes = state.nodes.map((item) => (
          item.id === node.id ? { ...item, body: nextBody, updatedAt: now() } : item
        ));
        return {
          state: { ...state, nodes },
          nodeId: node.id,
          message: `已在「${node.name}」中新增内容，现在可以搜索到。`,
        };
      }
      const title = validateContentName(payload.title || payload.name || '未命名文档');
      const spaceId = payload.targetSpaceId || payload.spaceId || PERSONAL_ID;
      assertPersonalSpace(state, spaceId, userId);
      if (payload.replaceNodeId) {
        const nodes = state.nodes.map((node) => {
          if (node.id !== payload.replaceNodeId) return node;
          return { ...node, name: title, body, format: 'doc', type: 'doc', fileName: undefined, mime: undefined, updatedAt: now() };
        });
        return { state: { ...state, nodes }, nodeId: payload.replaceNodeId, message: `已将「${title}」写入「${state.spaces.find((s) => s.id === spaceId)?.name || ''}」，现在可以搜索到。` };
      }
      const created = createContent(state, {
        spaceId,
        parentId: payload.parentId || '',
        format: payload.format || 'doc',
        name: title,
      }, userId);
      const patched = {
        ...created.state,
        nodes: created.state.nodes.map((node) => (node.id === created.node.id ? { ...node, body } : node)),
      };
      const libraryName = state.spaces.find((s) => s.id === spaceId)?.name || '';
      const note = payload.fileRevise?.fileName
        ? `本轮无原 PDF/PPT 样例，未覆盖原文件。`
        : '';
      return {
        state: patched,
        nodeId: created.node.id,
        message: `已将「${title}」写入「${libraryName}」，现在可以搜索到。${note ? ` ${note}` : ''}`.trim(),
      };
    }
    case 'accept-suggest-revise': {
      const node = state.nodes.find((item) => item.id === payload.nodeId && !item.deletedAt);
      if (!node) throw Error('要修订的内容已不存在');
      assertPersonalSpace(state, node.spaceId, userId);
      const body = String(payload.body || '');
      const name = payload.name ? validateContentName(payload.name) : node.name;
      const nodes = state.nodes.map((item) => (
        item.id === node.id ? { ...item, name, body, updatedAt: now() } : item
      ));
      return { state: { ...state, nodes }, nodeId: node.id, message: `已接受修订，「${name}」已覆盖生效，现在可以搜索到。` };
    }
    case 'apply-modify-result': {
      const node = state.nodes.find((item) => item.id === payload.nodeId && !item.deletedAt);
      if (!node) throw Error('要修改的内容已不存在');
      assertPersonalSpace(state, node.spaceId, userId);
      const body = String(payload.body || '');
      const name = payload.name ? validateContentName(payload.name) : node.name;
      const nodes = state.nodes.map((item) => (
        item.id === node.id ? { ...item, name, body, updatedAt: now() } : item
      ));
      return { state: { ...state, nodes }, nodeId: node.id, message: `已按你的指定修改「${name}」，现在可以搜索到。` };
    }

    default:
      throw Error(`不支持的操作：${payload.type}`);
  }
}
