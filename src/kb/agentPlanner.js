import { originalPosition, libraryType, contentTree } from './access.js';
import { PROTECTED_REVIEW_DOC_IDS, REVIEW_DOC_SAMPLE, REVIEW_LIBRARY_ID, REVIEW_LIBRARY_NAME, toolLabel } from './agentToolCatalog.js';
import { defaultDestination, destinationPathLabel } from './agentDest.js';

const PERSONAL_ID = 'space-personal';
const PERSONAL_NAME = '周宁的个人知识库';

export function normalizeAgentQuestion(text) {
  return String(text || '').trim().replace(/[？?。！!]+$/g, '').trim();
}

function personalSpace(state, userId) {
  return state.spaces.find((space) => space.id === PERSONAL_ID && !space.deletedAt)
    || state.spaces.find((space) => space.kind === 'personal' && !space.deletedAt && (space.ownerId === userId || space.responsibleId === userId) && space.id !== REVIEW_LIBRARY_ID);
}

function activePersonalNodes(state, userId) {
  const space = personalSpace(state, userId);
  if (!space) return [];
  return state.nodes.filter((node) => node.spaceId === space.id && !node.deletedAt);
}

function ownedPersonalNodes(state, userId) {
  const spaceIds = new Set(
    state.spaces
      .filter((space) => space.kind === 'personal' && !space.deletedAt && (space.ownerId === userId || space.responsibleId === userId))
      .map((space) => space.id),
  );
  return state.nodes.filter((node) => spaceIds.has(node.spaceId) && !node.deletedAt);
}

function findByName(nodes, name) {
  const needle = String(name || '').trim();
  return nodes.find((node) => node.name === needle);
}

function pathFor(state, node) {
  if (!node) return '';
  try { return originalPosition(state, node); } catch { return node.name; }
}

function libraryPath(space, folderName = '全部') {
  return `${space?.name || PERSONAL_NAME} / ${folderName}`;
}

function citedPersonal(knowledge = [], state) {
  const libs = (knowledge || []).filter((item) => item.type === 'library' && item.id);
  if (!libs.length) return { spaceId: PERSONAL_ID, asked: false };
  for (const item of libs) {
    if (item.id === PERSONAL_ID || item.id === REVIEW_LIBRARY_ID) {
      return { spaceId: item.id, asked: true };
    }
    const space = state?.spaces?.find((entry) => entry.id === item.id && !entry.deletedAt);
    if (space?.kind === 'personal') {
      return { spaceId: item.id, asked: true };
    }
  }
  return { spaceId: libs[0].id, asked: true, nonPersonal: true };
}

function askWhichPersonalLibrary(baseTurn, state, userId, targetMeta, pending = {}) {
  const options = state.spaces
    .filter((item) => item.kind === 'personal' && !item.deletedAt && (item.ownerId === userId || item.responsibleId === userId))
    .map((item) => ({ id: item.id, name: item.name }));
  return baseTurn({
    brandNote: '等待你确认',
    body: targetMeta.nonPersonal
      ? '写入哪个个人知识库？本轮只能写入个人库。'
      : '写入哪个个人知识库？',
    tools: [tool('propose-write', '需指定个人库', 'needs-confirm')],
    askTargetLibrary: { options, title: pending.title || '对话沉淀说明', fileRevise: pending.fileRevise || null },
  });
}

function tool(id, summary, status = 'queued') {
  return { id, name: toolLabel(id), summary, status, elapsed: '' };
}

function baseTurn({ brandNote, body, tools, extras = {}, ...rest }) {
  return {
    brandNote,
    body,
    tools,
    listResult: null,
    searchResult: null,
    docSegments: null,
    dedup: null,
    clarify: null,
    preview: null,
    opConfirm: null,
    archive: null,
    askTargetLibrary: null,
    splitHint: null,
    success: null,
    autoApply: null,
    suggestCreate: null,
    suggestRevise: null,
    modifyResult: null,
    conflictCard: null,
    suggestMerge: null,
    suggestSplit: null,
    ...extras,
    ...rest,
  };
}

function nodeRef(node) {
  return node ? { id: node.id, name: node.name, type: node.type, format: node.format, spaceId: node.spaceId, parentId: node.parentId || '' } : null;
}

function dedupTop3(state, userId, title, body) {
  const personal = activePersonalNodes(state, userId).filter((node) => node.type === 'doc' && node.id !== REVIEW_DOC_SAMPLE);
  const reviewSample = state.nodes.find((node) => node.id === REVIEW_DOC_SAMPLE && !node.deletedAt);
  const pool = [...personal];
  if (reviewSample) pool.unshift(reviewSample);
  const scored = pool.map((node, index) => {
    let score = 70 - index * 8;
    if (node.name.includes('示例') || title.includes('示例')) score += 15;
    if ((node.body || '').includes((body || '').slice(0, 8))) score += 5;
    return {
      id: node.id,
      name: node.name,
      summary: String(node.body || '').replace(/\s+/g, ' ').slice(0, 48),
      similarity: Math.max(52, Math.min(96, score)),
      sourceType: node.format === 'file' ? 'PDF' : '文档',
    };
  }).sort((a, b) => b.similarity - a.similarity).slice(0, 3);
  return scored.map((item) => ({ ...item, similarityLabel: `${item.similarity}%` }));
}


function quotedParts(q) {
  return [...String(q || '').matchAll(/[「"]([^」"]+)[」"]/g)].map((match) => ({
    name: match[1],
    index: match.index,
  }));
}

function splitQuotedByMarker(q, markerRe) {
  const parts = quotedParts(q);
  const marker = String(q || '').search(markerRe);
  if (marker < 0) return { before: parts.map((part) => part.name), after: [] };
  return {
    before: parts.filter((part) => part.index < marker).map((part) => part.name),
    after: parts.filter((part) => part.index > marker).map((part) => part.name),
  };
}

function resolveNamedDestination(state, userId, destName) {
  if (!destName) return null;
  const spaces = (state.spaces || []).filter((space) => (
    space.kind === 'personal'
    && !space.deletedAt
    && (space.ownerId === userId || space.responsibleId === userId)
  ));
  const lib = spaces.find((space) => space.name === destName);
  if (lib) {
    return {
      spaceId: lib.id,
      parentId: '',
      pathLabel: destinationPathLabel(state, lib.id, ''),
    };
  }
  const owned = ownedPersonalNodes(state, userId);
  const folder = owned.find((node) => node.type === 'folder' && node.name === destName);
  if (folder) {
    return {
      spaceId: folder.spaceId,
      parentId: folder.id,
      pathLabel: destinationPathLabel(state, folder.spaceId, folder.id),
    };
  }
  return null;
}


function isDocLike(node) {
  return node && node.type !== 'folder' && node.format !== 'file';
}

function buildMergedBody(sources) {
  return sources.map((node, index) => (
    `## ${index + 1}. ${node.name}\n\n${String(node.body || '').trim() || '（原文为空）'}`
  )).join('\n\n---\n\n');
}

function sanitizeSplitTitle(raw, fallback) {
  const cleaned = String(raw || '')
    .replace(/[\\/:*?"<>|]/g, '·')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
  return cleaned || fallback;
}

function planSplitParts(source) {
  const body = String(source.body || '');
  const headingRe = /^(#{1,3}\s+.+|[一二三四五六七八九十]+[、.].+|第[一二三四五六七八九十]+[章节].+)$/gm;
  const matches = [...body.matchAll(headingRe)];
  let parts = [];
  if (matches.length >= 2) {
    for (let i = 0; i < matches.length; i += 1) {
      const start = matches[i].index;
      const end = i + 1 < matches.length ? matches[i + 1].index : body.length;
      const title = sanitizeSplitTitle(matches[i][0].replace(/^#+\s*/, ''), `章节 ${i + 1}`);
      parts.push({
        id: `split-part-${i + 1}`,
        title,
        body: body.slice(start, end).trim(),
        selected: true,
        expanded: false,
      });
    }
  } else {
    const chunks = body.split(/\n{2,}/).map((item) => item.trim()).filter(Boolean);
    if (chunks.length >= 2) {
      parts = chunks.slice(0, 8).map((chunk, index) => ({
        id: `split-part-${index + 1}`,
        title: sanitizeSplitTitle(`${source.name} · 第 ${index + 1} 篇`, `第 ${index + 1} 篇`),
        body: chunk,
        selected: true,
        expanded: false,
      }));
    }
  }
  const truncated = parts.length > 6;
  const shown = parts.slice(0, 6);
  return { parts: shown, truncated, plannedCount: parts.length };
}

function defaultDestForSources(state, sources) {
  const first = sources[0];
  const spaceId = first.spaceId;
  const parentIds = [...new Set(sources.map((node) => node.parentId || ''))];
  const parentId = parentIds.length === 1 ? parentIds[0] : '';
  return {
    spaceId,
    parentId,
    pathLabel: destinationPathLabel(state, spaceId, parentId),
  };
}

export function planAgentTurn(state, userId, question, knowledge = []) {
  const q = normalizeAgentQuestion(question);
  const space = personalSpace(state, userId);
  const nodes = activePersonalNodes(state, userId);
  const note = nodes.find((node) => node.name === '本周要整理的口径') || nodes.find((node) => node.id === 'doc-note');
  const folder = nodes.find((node) => node.name === '会议纪要' && node.type === 'folder');
  const temps = ['临时备忘甲', '临时备忘乙', '临时备忘丙'].map((name) => findByName(nodes, name)).filter(Boolean);
  const targetMeta = citedPersonal(knowledge, state);

  if (!q) {
    return baseTurn({
      brandNote: '未能完成操作',
      body: '请先写下要在个人知识库里完成的操作。',
      tools: [],
    });
  }

  // Shared / plaza refusal
  if (/共享库|知识广场|广场/.test(q) && /移动|复制|写入|删除|新建|上传/.test(q)) {
    return baseTurn({
      brandNote: '未能完成操作',
      body: '只能在个人知识库中操作，不能把内容移入或复制到共享库/广场。',
      tools: [tool('move-nodes', '只能操作个人知识库', 'failed')],
    });
  }

  // Batch over limit
  if (/一次删除四|删除四份|批量删除4|删除全部临时/.test(q) || (q.includes('删除') && /四份|4\s*项|超过\s*3/.test(q))) {
    return baseTurn({
      brandNote: '未能完成操作',
      body: '一次最多处理 3 条。请拆成两次再说，例如先删其中 2 条，再删剩下的。',
      tools: [tool('delete-nodes', '请求超过 3 条，已提示拆分', 'failed')],
      splitHint: { max: 3, message: '一次最多处理 3 条，请拆分后再试。' },
    });
  }

  // Ambiguous delete
  if (/删掉那个文件|删除那个文件|把那个删了|删一下那个/.test(q)) {
    const candidates = nodes.filter((node) => node.type !== 'folder').slice(0, 4).map((node) => ({
      id: node.id,
      name: node.name,
      path: pathFor(state, node),
      type: node.type,
    }));
    return baseTurn({
      brandNote: '等待你确认',
      body: '你指的是哪一项？请先选一个，我再给出删除确认。',
      tools: [tool('list-nodes', '需要先澄清对象', 'success')],
      clarify: {
        prompt: '你指的是哪一项？',
        action: 'delete-nodes',
        candidates,
      },
    });
  }

  // List
  if (/列出|有哪些文件|有哪些内容|目录/.test(q) && /个人|知识库|库/.test(q)) {
    const list = nodes.map((node) => ({ id: node.id, name: node.name, type: node.type === 'folder' ? '文件夹' : (node.format === 'file' ? '文件' : '文档') }));
    return baseTurn({
      brandNote: '已完成检索与读取',
      body: `「${space?.name || PERSONAL_NAME}」当前可见 ${list.length} 项：`,
      tools: [tool('list-nodes', `已列出 ${list.length} 项`, 'success')],
      listResult: list,
    });
  }

  // Search
  if (/^搜索|^查找|搜索「|搜索本周|找一下/.test(q) || (q.includes('搜索') && !q.includes('查重'))) {
    const needle = (q.match(/[「"]([^」"]+)[」"]/) || [])[1] || (q.includes('本周') ? '本周' : q.replace(/搜索|查找|找一下/g, '').trim());
    const hits = nodes.filter((node) => `${node.name}${node.body || ''}`.includes(needle)).slice(0, 5)
      .map((node) => ({ id: node.id, name: node.name, snippet: String(node.body || '').slice(0, 40) }));
    return baseTurn({
      brandNote: '已完成检索与读取',
      body: hits.length ? `在个人知识库中找到 ${hits.length} 条与「${needle}」相关的内容。` : `未找到与「${needle}」直接对应的已生效内容。`,
      tools: [tool('search-kb', hits.length ? `命中 ${hits.length} 条` : '无命中', 'success')],
      searchResult: hits,
    });
  }

  // Open long / segments
  if (/过长|分段|继续读取/.test(q) || /打开.*示例文稿/.test(q) && /长|分段/.test(q)) {
    const sample = state.nodes.find((node) => node.id === REVIEW_DOC_SAMPLE) || note;
    const full = String(sample?.body || '示例正文。').repeat(1);
    const parts = [
      full.slice(0, Math.min(120, full.length)) || '示例文稿前段：供确认与打回演示。',
      '（下段）可继续查看后半：打回会覆盖同一 draftId；确认后才生效。',
      '（末段）与问卷卡、新建草稿、划词即时写互不混用。',
    ];
    return baseTurn({
      brandNote: '已完成检索与读取',
      body: '文档较长，已先展示前段。',
      tools: [tool('open-doc', `已打开「${sample?.name || '示例文稿'}」前段`, 'success')],
      docSegments: { title: sample?.name || '示例文稿', parts, index: 0 },
    });
  }

  // Open / meta / locate / download / print / favorite / pin
  if (/打开「|打开本周|查看「本周|打开内容/.test(q) && !/新建|删除|重命名|移动/.test(q)) {
    const target = note || nodes[0];
    if (!target) {
      return baseTurn({ brandNote: '未能完成操作', body: '个人知识库里暂时没有可打开的内容。', tools: [tool('open-doc', '无内容', 'failed')] });
    }
    return baseTurn({
      brandNote: '已完成检索与读取',
      body: `《${target.name}》\n\n${target.body || '（无正文）'}`,
      tools: [tool('open-doc', `已打开「${target.name}」`, 'success')],
    });
  }

  if (/详情/.test(q)) {
    const target = note || nodes[0];
    return baseTurn({
      brandNote: '已完成检索与读取',
      body: target
        ? `名称：${target.name}\n类型：${target.type}\n位置：${pathFor(state, target)}\n更新：${target.updatedAt || '—'}`
        : '未找到对象。',
      tools: [tool('get-meta', target ? `已查看「${target.name}」` : '失败', target ? 'success' : 'failed')],
    });
  }

  if (/所在位置|在哪/.test(q)) {
    const target = note || nodes[0];
    return baseTurn({
      brandNote: '已完成检索与读取',
      body: target ? `「${target.name}」位于：${pathFor(state, target)}` : '未找到对象。',
      tools: [tool('locate-node', target ? pathFor(state, target) : '失败', target ? 'success' : 'failed')],
    });
  }

  if (/下载/.test(q)) {
    const target = note || nodes[0];
    return baseTurn({
      brandNote: '已完成检索与读取',
      body: target ? `已准备下载「${target.name}」（原型模拟，不会真正落盘）。` : '未找到对象。',
      tools: [tool('download-node', target ? `已触发「${target.name}」` : '失败', target ? 'success' : 'failed')],
    });
  }

  if (/打印/.test(q)) {
    const target = note || nodes[0];
    return baseTurn({
      brandNote: '已完成检索与读取',
      body: target ? `已准备打印「${target.name}」（原型模拟）。` : '未找到对象。',
      tools: [tool('print-node', target ? `已触发「${target.name}」` : '失败', target ? 'success' : 'failed')],
    });
  }

  if (/收藏/.test(q)) {
    const target = note || nodes[0];
    return baseTurn({
      brandNote: '已完成检索与读取',
      body: target ? `已为「${target.name}」切换收藏状态。` : '未找到对象。',
      tools: [tool('favorite-node', target ? `已更新「${target.name}」` : '失败', target ? 'success' : 'failed')],
      success: target ? { kind: 'favorite', nodeId: target.id, name: target.name } : null,
      autoApply: target ? { type: 'favorite', nodeId: target.id } : null,
    });
  }

  if (/置顶/.test(q)) {
    const target = note || nodes[0];
    return baseTurn({
      brandNote: '已完成检索与读取',
      body: target ? `已为「${target.name}」切换置顶状态。` : '未找到对象。',
      tools: [tool('pin-item', target ? `已更新「${target.name}」` : '失败', target ? 'success' : 'failed')],
      success: target ? { kind: 'pin', nodeId: target.id, name: target.name } : null,
      autoApply: target ? { type: 'pin', nodeId: target.id } : null,
    });
  }

  // Create doc preview
  if (/新建文档|创建文档|写一篇/.test(q)) {
    const name = (q.match(/[「"]([^」"]+)[」"]/) || [])[1] || '周会纪要';
    const dest = defaultDestination(state, userId, knowledge);
    return baseTurn({
      brandNote: '等待你确认',
      body: '已准备新建预览，确认前个人库列表不会变化。',
      tools: [tool('create-doc', '待你确认', 'needs-confirm')],
      preview: {
        toolId: 'create-doc',
        title: '预览',
        typeLabel: '文档',
        fields: [
          { label: '名称', value: name },
          { label: '类型', value: '文档' },
        ],
        destination: dest,
        primaryLabel: '创建',
        payload: { type: 'create-doc', name, spaceId: dest.spaceId, parentId: dest.parentId || '', format: 'doc' },
      },
    });
  }

  if (/建文件夹|新建文件夹|创建文件夹/.test(q)) {
    const name = (q.match(/[「"]([^」"]+)[」"]/) || [])[1] || '会议纪要';
    const dest = defaultDestination(state, userId, knowledge);
    return baseTurn({
      brandNote: '等待你确认',
      body: '已准备文件夹预览，确认前列表不变。',
      tools: [tool('create-folder', '待你确认', 'needs-confirm')],
      preview: {
        toolId: 'create-folder',
        title: '预览',
        typeLabel: '文件夹',
        fields: [
          { label: '名称', value: name },
          { label: '类型', value: '文件夹' },
        ],
        destination: dest,
        primaryLabel: '创建',
        payload: { type: 'create-folder', name, spaceId: dest.spaceId, parentId: dest.parentId || '' },
      },
    });
  }

  if (/上传/.test(q) && !/附件/.test(q)) {
    const fileName = (q.match(/[「"]([^」"]+)[」"]/) || [])[1] || '会议纪要.pdf';
    const dest = defaultDestination(state, userId, knowledge);
    return baseTurn({
      brandNote: '等待你确认',
      body: '已准备上传预览。作曲器里的附件不会假装已经进库。',
      tools: [tool('upload-files', '待你确认', 'needs-confirm')],
      preview: {
        toolId: 'upload-files',
        title: '预览',
        typeLabel: '文件',
        fields: [
          { label: '名称', value: fileName },
          { label: '类型', value: '文件' },
          { label: '大小', value: '248 KB' },
        ],
        destination: dest,
        primaryLabel: '上传',
        payload: { type: 'upload-files', name: fileName, spaceId: dest.spaceId, parentId: dest.parentId || '', sizeLabel: '248 KB' },
      },
    });
  }

  if (/建个人知识库|新建个人库|创建个人知识库/.test(q)) {
    const name = (q.match(/[「"]([^」"]+)[」"]/) || [])[1] || '临时备忘库';
    return baseTurn({
      brandNote: '等待你确认',
      body: '将新建一个仅自己可见的个人知识库。',
      tools: [tool('create-personal-library', '待你确认', 'needs-confirm')],
      opConfirm: {
        toolId: 'create-personal-library',
        danger: false,
        title: `建个人知识库「${name}」？`,
        impact: '名称需 1–40 字，且不能与你已有知识库重名。',
        items: [{ name }],
        primaryLabel: '确认',
        payload: { type: 'create-personal-library', name },
      },
    });
  }

  if (/知识库设置|改简介|修改简介/.test(q)) {
    const description = (q.match(/改成[「"]([^」"]+)[」"]/) || q.match(/简介[为成]?[「"]([^」"]+)[」"]/) || [])[1] || '个人草稿与备忘';
    return baseTurn({
      brandNote: '等待你确认',
      body: '将更新个人知识库设置。',
      tools: [tool('update-library', '待你确认', 'needs-confirm')],
      opConfirm: {
        toolId: 'update-library',
        danger: false,
        title: '更新知识库设置？',
        changes: [
          { label: '变更前', value: space?.description || '（空）' },
          { label: '变更后', value: description },
        ],
        primaryLabel: '确认',
        payload: { type: 'update-library', spaceId: space?.id || PERSONAL_ID, description },
      },
    });
  }

  if (/删除知识库|删库/.test(q)) {
    return baseTurn({
      brandNote: '未能完成操作',
      body: 'Agent 暂不支持删除知识库。请到人侧知识库设置处理。',
      tools: [tool('list-nodes', 'Agent 暂不支持该操作', 'failed')],
    });
  }

  // Rename
  if (/重命名|改名/.test(q)) {
    const split = splitQuotedByMarker(q, /为|改成/);
    const named = split.before[0];
    const owned = ownedPersonalNodes(state, userId);
    const target = (named && (findByName(owned, named) || findByName(nodes, named)))
      || (!named ? (note || nodes.find((node) => node.type !== 'folder')) : null);
    const newName = split.after[0]
      || (q.match(/为[「"]([^」"]+)[」"]/) || q.match(/改成[「"]([^」"]+)[」"]/) || [])[1]
      || '本周口径草稿';
    if (!target) {
      return baseTurn({ brandNote: '未能完成操作', body: '没有可重命名的对象。', tools: [tool('rename-node', '失败', 'failed')] });
    }
    return baseTurn({
      brandNote: '等待你确认',
      body: '确认前名称不会变化。可在确认卡内直接改名。',
      tools: [tool('rename-node', '待你确认', 'needs-confirm')],
      opConfirm: {
        toolId: 'rename-node',
        danger: false,
        title: '重命名文档？',
        rename: { from: target.name, to: newName },
        primaryLabel: '确认',
        payload: { type: 'rename-node', nodeId: target.id, name: newName },
      },
    });
  }

  // Move / copy batch or single
  if (/移动/.test(q)) {
    const split = splitQuotedByMarker(q, /到|至/);
    const sourceNames = split.before;
    let items = sourceNames.map((name) => findByName(nodes, name)).filter(Boolean);
    // 「到」之后的名字只作目标，不进被移动 items
    if (!items.length && /两|2|三|3/.test(q) && temps.length) items = temps.slice(0, /三|3/.test(q) ? 3 : 2);
    if (!items.length && note && !sourceNames.length) items = [note];
    if (!items.length) {
      return baseTurn({
        brandNote: '未能完成操作',
        body: '没有找到要移动的内容。',
        tools: [tool('move-nodes', '无对象', 'failed')],
      });
    }
    if (items.length > 3) {
      return baseTurn({
        brandNote: '未能完成操作',
        body: '一次最多处理 3 条。请拆分后再试。',
        tools: [tool('move-nodes', '超过 3 条', 'failed')],
        splitHint: { max: 3, message: '一次最多处理 3 条，请拆分后再试。' },
      });
    }
    const namedDest = split.after[0] || '';
    const resolvedDest = resolveNamedDestination(state, userId, namedDest);
    const destFolder = folder || { id: '', name: '会议纪要' };
    const dest = resolvedDest || {
      spaceId: space?.id || PERSONAL_ID,
      parentId: destFolder.id || '',
      pathLabel: libraryPath(space, destFolder.name || '全部'),
    };
    const destParentName = dest.parentId
      ? ((state.nodes || []).find((node) => node.id === dest.parentId)?.name || '')
      : '';
    return baseTurn({
      brandNote: '等待你确认',
      body: '确认前位置不会变化。可在确认卡中改选目标位置。',
      tools: [tool('move-nodes', '待你确认', 'needs-confirm')],
      opConfirm: {
        toolId: 'move-nodes',
        danger: false,
        title: items.length > 1 ? `移动 ${items.length} 项？` : `移动「${items[0].name}」？`,
        items: items.map((item) => ({ id: item.id, name: item.name })),
        destination: dest,
        blockedIds: items.map((item) => item.id),
        primaryLabel: '确认',
        payload: {
          type: 'move-nodes',
          nodeIds: items.map((item) => item.id),
          spaceId: dest.spaceId,
          parentId: dest.parentId || '',
          parentName: destParentName,
        },
      },
    });
  }

  if (/复制/.test(q)) {
    const split = splitQuotedByMarker(q, /到|至/);
    const named = split.before[0];
    const owned = ownedPersonalNodes(state, userId);
    const target = (named && (findByName(owned, named) || findByName(nodes, named)))
      || (!named ? (note || nodes.find((node) => node.type !== 'folder')) : null);
    if (!target) {
      return baseTurn({ brandNote: '未能完成操作', body: '没有可复制的对象。', tools: [tool('copy-nodes', '失败', 'failed')] });
    }
    const dest = resolveNamedDestination(state, userId, split.after[0]) || defaultDestination(state, userId, knowledge);
    return baseTurn({
      brandNote: '等待你确认',
      body: '确认前不会生成副本。可在确认卡中改选目标位置。',
      tools: [tool('copy-nodes', '待你确认', 'needs-confirm')],
      opConfirm: {
        toolId: 'copy-nodes',
        danger: false,
        title: `复制「${target.name}」？`,
        items: [{ id: target.id, name: target.name }],
        destination: dest,
        primaryLabel: '确认',
        payload: { type: 'copy-nodes', nodeIds: [target.id], spaceId: dest.spaceId, parentId: dest.parentId || '' },
      },
    });
  }

  // Batch delete 2-3
  if (/删除/.test(q) && !/恢复|永久|彻底/.test(q) && (/两|2|三|3|临时备忘/.test(q))) {
    const named = [...q.matchAll(/[「"]([^」"]+)[」"]/g)].map((match) => match[1]);
    // Single exact quote like 「临时备忘甲」 should not force the whole temp batch.
    if (named.length === 1) {
      // fall through to single delete
    } else {
    let items = temps;
    if (/两|2/.test(q) && !/三|3/.test(q)) items = temps.slice(0, 2);
    if (/三|3/.test(q)) items = temps.slice(0, 3);
    if (named.length) items = named.map((name) => findByName(nodes, name)).filter(Boolean);
    if (!items.length && /这三份临时备忘|三份临时备忘/.test(q)) items = temps.slice(0, 3);
    if (!items.length) items = temps.slice(0, 2);
    if (items.length > 3) {
      return baseTurn({
        brandNote: '未能完成操作',
        body: '一次最多处理 3 条。请拆分后再试。',
        tools: [tool('delete-nodes', '超过 3 条', 'failed')],
        splitHint: { max: 3, message: '一次最多处理 3 条，请拆分后再试。' },
      });
    }
    if (!items.length) {
      return baseTurn({ brandNote: '未能完成操作', body: '没有找到可删除的临时备忘。可先「恢复示例」再试。', tools: [tool('delete-nodes', '无对象', 'failed')] });
    }
    const protectedHit = items.find((item) => PROTECTED_REVIEW_DOC_IDS.has(item.id));
    if (protectedHit) {
      return baseTurn({
        brandNote: '未能完成操作',
        body: `「${protectedHit.name}」是原型评审说明，不能删除。如需回收站样例，请复制「示例文稿」后再删副本。`,
        tools: [tool('delete-nodes', '原型评审说明受保护', 'failed')],
      });
    }
    return baseTurn({
      brandNote: '等待你确认',
      body: '删除后将移入回收站，可在回收站恢复。',
      tools: [tool('delete-nodes', '待你确认', 'needs-confirm')],
      opConfirm: {
        toolId: 'delete-nodes',
        danger: true,
        dangerText: '删除后将移入回收站，可在回收站恢复。',
        title: `删除 ${items.length} 项内容？`,
        items: items.map((item) => ({ id: item.id, name: item.name })),
        primaryLabel: '删除',
        payload: { type: 'delete-nodes', nodeIds: items.map((item) => item.id) },
      },
    });
    }
  }

  // Single delete
  if (/删除|删掉/.test(q) && !/永久|彻底|知识库|恢复/.test(q)) {
    const name = (q.match(/[「"]([^」"]+)[」"]/) || [])[1];
    const owned = ownedPersonalNodes(state, userId);
    const target = (name && (findByName(owned, name) || findByName(nodes, name))) || note;
    if (!target) {
      return baseTurn({ brandNote: '未能完成操作', body: '没有找到要删除的内容。', tools: [tool('delete-nodes', '无对象', 'failed')] });
    }
    // Prefer pre-card intercept for protected review guides (N1 follow-up).
    if (PROTECTED_REVIEW_DOC_IDS.has(target.id)) {
      return baseTurn({
        brandNote: '未能完成操作',
        body: `「${target.name}」是原型评审说明，不能删除。如需回收站样例，请复制「示例文稿」后再删副本。`,
        tools: [tool('delete-nodes', '原型评审说明受保护', 'failed')],
      });
    }
    return baseTurn({
      brandNote: '等待你确认',
      body: '删除后将移入回收站，可在回收站恢复。',
      tools: [tool('delete-nodes', '待你确认', 'needs-confirm')],
      opConfirm: {
        toolId: 'delete-nodes',
        danger: true,
        dangerText: '删除后将移入回收站，可在回收站恢复。',
        title: `删除「${target.name}」？`,
        items: [{ id: target.id, name: target.name }],
        primaryLabel: '删除',
        payload: { type: 'delete-nodes', nodeIds: [target.id] },
      },
    });
  }

  // Restore — Agent offline
  if (/恢复/.test(q)) {
    return baseTurn({
      brandNote: '未能完成操作',
      body: 'Agent 暂不支持恢复。请到人侧回收站处理。',
      tools: [tool('list-nodes', 'Agent 暂不支持该操作', 'failed')],
    });
  }

  // Permanent delete — Agent offline
  if (/永久删除|彻底删除/.test(q)) {
    return baseTurn({
      brandNote: '未能完成操作',
      body: 'Agent 暂不支持永久删除。请到人侧回收站处理。',
      tools: [tool('list-nodes', 'Agent 暂不支持该操作', 'failed')],
    });
  }

  // Knowledge conflict card (independent)
  if (/知识冲突|冲突检测|查重|疑似重复|逻辑矛盾/.test(q) && !/写入|新建|修订/.test(q)) {
    const sample = state.nodes.find((node) => node.id === REVIEW_DOC_SAMPLE && !node.deletedAt);
    const noteDoc = note;
    return baseTurn({
      brandNote: '已完成冲突检测',
      body: '发现需要你处理的知识冲突。可对某个文件发起删除或修改。',
      tools: [tool('dedup-search', '已汇总相似与矛盾', 'success')],
      conflictCard: {
        status: 'open',
        similar: [
          {
            id: sample?.id || 'doc-agent-sample',
            name: sample?.name || '示例文稿',
            reason: '与待写入主题高度相似，疑似重复。',
            similarity: '85%',
          },
        ].filter((item) => item.id),
        contradictions: noteDoc ? [
          {
            id: noteDoc.id,
            name: noteDoc.name,
            lines: [
              '口径 A：个人资料协作前须先移入组织库。',
              '口径 B：个人库内可直接邀请协作者（与现行规则冲突）。',
              '建议：以组织库协作为准，个人库保持仅本人。',
            ],
          },
        ] : [],
      },
    });
  }

  // Merge docs → suggestMerge (N1: before C/B/A)
  if (/合并|合成一篇|合成一稿|合成一份|合并成/.test(q)) {
    const names = quotedParts(q).map((part) => part.name);
    const owned = ownedPersonalNodes(state, userId);
    let sources = names
      .map((name) => findByName(owned, name) || findByName(nodes, name) || state.nodes.find((node) => node.name === name && !node.deletedAt))
      .filter(Boolean);
    const ignored = [];
    sources = sources.filter((node) => {
      if (!isDocLike(node)) {
        ignored.push(node.name);
        return false;
      }
      return true;
    });
    // de-dup by id while keeping order
    const seen = new Set();
    sources = sources.filter((node) => {
      if (seen.has(node.id)) return false;
      seen.add(node.id);
      return true;
    });
    if (!names.length) {
      // fallback demo pair when AI/user says merge without quotes
      const sample = state.nodes.find((node) => node.id === REVIEW_DOC_SAMPLE && !node.deletedAt);
      const noteDoc = note;
      sources = [sample, noteDoc].filter(Boolean);
    }
    if (sources.length < 2) {
      return baseTurn({
        brandNote: '未能完成操作',
        body: '请选择 2～3 篇文稿再合并。',
        tools: [tool('merge-docs', '源数量不足', 'failed')],
      });
    }
    if (sources.length > 3) {
      return baseTurn({
        brandNote: '未能完成操作',
        body: '一次最多合并 3 篇，请拆开处理。',
        tools: [tool('merge-docs', '超过 3 篇', 'failed')],
      });
    }
    const spaceIds = [...new Set(sources.map((node) => node.spaceId))];
    if (spaceIds.length > 1) {
      return baseTurn({
        brandNote: '未能完成操作',
        body: '只能合并同一人个人知识库内的文稿。',
        tools: [tool('merge-docs', '跨库不可用', 'failed')],
      });
    }
    const dest = defaultDestForSources(state, sources);
    const title = `${sources[0].name}（合并稿）`;
    const body = buildMergedBody(sources);
    const ignoreNote = ignored.length ? `\n已忽略非文稿：${ignored.join('、')}。` : '';
    return baseTurn({
      brandNote: '等待你确认',
      body: `已生成合并建议（${sources.length} 篇）。接受后按你选择的落库方式立即生效，无待审。${ignoreNote}`,
      tools: [tool('merge-docs', '建议合并待确认', 'needs-confirm')],
      suggestMerge: {
        status: 'open',
        draftId: `draft-merge-${sources.map((node) => node.id).join('-')}`,
        sources: sources.map((node) => ({
          id: node.id,
          name: node.name,
          spaceId: node.spaceId,
          protected: PROTECTED_REVIEW_DOC_IDS.has(node.id),
        })),
        title,
        generatedTitle: title,
        body,
        expanded: true,
        mode: 'create',
        replaceNodeId: sources[0].id,
        trashOtherSources: false,
        destination: dest,
        lockSpaceId: dest.spaceId,
        titleDirty: false,
        feedbackOpen: false,
        feedback: '',
        notice: '',
      },
    });
  }

  // Split doc → suggestSplit (N1: before C/B/A)
  if (/拆分|拆成多篇|按章节拆|拆开入库|拆成几篇/.test(q)) {
    const name = (q.match(/[「"]([^」"]+)[」"]/) || [])[1];
    const owned = ownedPersonalNodes(state, userId);
    let target = name
      ? (findByName(owned, name) || findByName(nodes, name) || state.nodes.find((node) => node.name === name && !node.deletedAt))
      : null;
    if (!target && /完整的用户使用场景说明|场景说明/.test(q)) {
      target = state.nodes.find((node) => node.id === 'doc-agent-scenarios-guide' && !node.deletedAt);
    }
    if (!target) {
      target = state.nodes.find((node) => node.id === 'doc-agent-scenarios-guide' && !node.deletedAt)
        || state.nodes.find((node) => node.id === REVIEW_DOC_SAMPLE && !node.deletedAt)
        || note;
    }
    if (!target || !isDocLike(target)) {
      return baseTurn({
        brandNote: '未能完成操作',
        body: '没有找到可拆分的文稿。',
        tools: [tool('split-doc', '无对象', 'failed')],
      });
    }
    const planned = planSplitParts(target);
    if (planned.parts.length < 2) {
      return baseTurn({
        brandNote: '未能完成操作',
        body: `「${target.name}」暂拆不出 ≥2 篇，可改用建议修订或新增单篇。`,
        tools: [tool('split-doc', '无法拆出多篇', 'failed')],
      });
    }
    const dest = {
      spaceId: target.spaceId,
      parentId: target.parentId || '',
      pathLabel: destinationPathLabel(state, target.spaceId, target.parentId || ''),
    };
    const truncateNote = planned.truncated
      ? `规划可拆 ${planned.plannedCount} 篇，卡面最多展示前 6 篇。`
      : '';
    return baseTurn({
      brandNote: '等待你确认',
      body: `已按大纲拆分「${target.name}」为 ${planned.parts.length} 篇建议。勾选后一次落库，无待审。${truncateNote ? ` ${truncateNote}` : ''}`,
      tools: [tool('split-doc', '建议拆分待确认', 'needs-confirm')],
      suggestSplit: {
        status: 'open',
        draftId: `draft-split-${target.id}`,
        sourceId: target.id,
        sourceName: target.name,
        sourceProtected: PROTECTED_REVIEW_DOC_IDS.has(target.id),
        parts: planned.parts,
        truncated: planned.truncated,
        plannedCount: planned.plannedCount,
        truncateNote,
        trashSource: false,
        destination: dest,
        lockSpaceId: dest.spaceId,
        feedbackOpen: false,
        feedback: '',
        notice: '',
        error: '',
      },
    });
  }

    // User-specified modify → C (direct apply, no confirm)
  if ((/把[「"].+[」"]\s*(改成|改为|更新为)|修改[「"].+[」"]|更新文档[「"]/.test(q) || /指定修改/.test(q)) && /「|“|"/.test(q) && !/拆分|拆成|合并|合成一篇/.test(q)) {
    const name = (q.match(/[「"]([^」"]+)[」"]/) || [])[1];
    const target = (name && (findByName(ownedPersonalNodes(state, userId), name) || findByName(nodes, name))) || note;
    if (!target) {
      return baseTurn({ brandNote: '未能完成操作', body: '没有找到要修改的文件。', tools: [tool('propose-write', '无对象', 'failed')] });
    }
    const nextBody = '一、已按你的指定更新\n二、关键结论已替换\n三、可直接检索生效内容';
    const changeNote = `已按你的要求修改「${target.name}」。`;
    return baseTurn({
      brandNote: '已写入个人知识库',
      body: `${changeNote}修改已生效，可检索。`,
      tools: [tool('propose-write', '已指定修改并生效', 'success')],
      modifyResult: {
        status: 'applied',
        nodeId: target.id,
        name: target.name,
        changeNote,
        body: nextBody,
        expanded: false,
      },
      autoApply: { type: 'apply-modify-result', nodeId: target.id, body: nextBody, name: target.name },
    });
  }

  // Suggest revise → B
  if (/建议修订|修订「|改改这份|帮我改改/.test(q) || (/修订/.test(q) && /示例文稿|本周要整理的口径/.test(q))) {
    const name = (q.match(/[「"]([^」"]+)[」"]/) || [])[1];
    const owned = ownedPersonalNodes(state, userId);
    const target = (name && (findByName(owned, name) || findByName(nodes, name)))
      || state.nodes.find((node) => node.id === REVIEW_DOC_SAMPLE && !node.deletedAt)
      || note;
    if (!target) {
      return baseTurn({ brandNote: '未能完成操作', body: '没有找到可修订的文件。', tools: [tool('propose-write', '无对象', 'failed')] });
    }
    const draftId = `draft-revise-${target.id}`;
    const body = `${String(target.body || '').slice(0, 120)}\n\n——\n建议修订稿：结构更清晰，结论前置。`;
    return baseTurn({
      brandNote: '等待你确认',
      body: `已生成对「${target.name}」的修订建议。接受后将覆盖原文并立即生效。`,
      tools: [tool('propose-write', '建议修订待确认', 'needs-confirm')],
      suggestRevise: {
        status: 'open',
        draftId,
        nodeId: target.id,
        name: target.name,
        changeNote: '重排结构、压缩冗余，并补充可检索结论句。',
        body,
        expanded: false,
        feedbackOpen: false,
        feedback: '',
      },
    });
  }

  // File-type demo → A suggest-create (new structured doc, not overwrite)
  if (/文件型|覆盖原文件|PDF|PPT/.test(q) && /修订|写入|覆盖/.test(q)) {
    if (!targetMeta.asked || targetMeta.nonPersonal) {
      return askWhichPersonalLibrary(baseTurn, state, userId, targetMeta, {
        title: '会议纪要（结构化修订稿）',
        fileRevise: { fileName: '季度汇报.pdf', note: '演示说明、未实删文件' },
      });
    }
    const dest = {
      spaceId: targetMeta.spaceId || space?.id || PERSONAL_ID,
      parentId: '',
      pathLabel: destinationPathLabel(state, targetMeta.spaceId || space?.id || PERSONAL_ID, ''),
    };
    const title = '会议纪要（结构化修订稿）';
    const body = '演示说明：本轮不预置「季度汇报.pdf」样例，接受后将新建结构化文稿，不会覆盖或删除任何原 PDF/PPT。\n\n一、结论\n二、待办';
    return baseTurn({
      brandNote: '等待你确认',
      body: '已生成结构化文稿建议。本轮无原 PDF/PPT 样例，接受后新建文稿，未覆盖原文件。',
      tools: [tool('propose-write', '建议新增结构化文稿', 'needs-confirm')],
      suggestCreate: {
        status: 'open',
        kind: 'new-file',
        draftId: 'draft-file-demo',
        title,
        typeLabel: '文档',
        body,
        expanded: false,
        destination: dest,
        fileRevise: { fileName: '季度汇报.pdf', note: '演示说明、未实删文件' },
      },
    });
  }

  // Suggest append content into existing file → A① append-to-doc
  if (/建议新增内容|追加到|往[「"].+[」"].*(追加|插入|补充|写入一段)|在[「"].+[」"].*(追加|插入|补充)|向[「"].+[」"].*新增|能不能把这段加到|补到[「"].+[」"].*之后/.test(q)) {
    const name = (q.match(/[「"]([^」"]+)[」"]/) || [])[1];
    const owned = ownedPersonalNodes(state, userId);
    const target = (name && (findByName(owned, name) || findByName(nodes, name)))
      || state.nodes.find((node) => node.id === REVIEW_DOC_SAMPLE && !node.deletedAt)
      || note;
    if (!target) {
      return baseTurn({ brandNote: '未能完成操作', body: '没有找到要追加内容的文件。', tools: [tool('append-to-doc', '无对象', 'failed')] });
    }
    const appendBody = '【新增段落】\n- 补充结论：个人库写入接受后立即生效。\n- 本段为追加内容，不新建文件，也不覆盖全文。';
    const anchorMatch = q.match(/[「"]([^」"]+)[」"]\s*(?:的)?(?:第.+?[章节段]|章|节).*(?:之后|后面)|(?:之后|后面)/);
    let anchor = '';
    let insertAt = '文件末尾';
    let anchorFallback = false;
    let notice = '';
    const chapterHint = (q.match(/(第[一二三四五六七八九十0-9]+[章节段]|[一二三四五六七八九十]+、)/) || [])[1] || '';
    if (chapterHint || /之后|后面/.test(q)) {
      anchor = chapterHint || '第三章';
      if (String(target.body || '').includes(anchor)) {
        insertAt = `${anchor}之后`;
      } else {
        insertAt = '文件末尾（原锚点未找到）';
        anchorFallback = true;
        notice = `未找到锚点「${anchor}」，接受后将改为文件末尾追加。`;
      }
    }
    return baseTurn({
      brandNote: '等待你确认',
      body: `已生成对「${target.name}」的文件内新增建议。接受后按插入位置写入并立即生效，不会新建文件。${notice ? ` ${notice}` : ''}`,
      tools: [tool('append-to-doc', '建议在文件内新增待确认', 'needs-confirm')],
      suggestCreate: {
        status: 'open',
        kind: 'into-file',
        draftId: `draft-append-${target.id}`,
        title: target.name,
        targetNodeId: target.id,
        targetName: target.name,
        insertNote: anchorFallback ? '原锚点未找到，改为末尾追加。' : '追加到指定位置（不新建文件，不覆盖全文）。',
        insertAt,
        anchor: anchor || '',
        anchorFallback,
        notice,
        targetPath: null,
        typeLabel: '文件内',
        body: appendBody,
        expanded: false,
        destination: null,
        fileRevise: null,
      },
    });
  }

  // Suggest create whole file → A-file (replaces archive pending write path)
  if (/写入|存档|沉淀|提议写入|整理.*进|保存到知识库|建议新增文件|建议新增/.test(q)) {
    const title = ((q.match(/[「"]([^」"]+)[」"]/) || [])[1] || '对话沉淀说明');
    if (!targetMeta.asked || targetMeta.nonPersonal) {
      return askWhichPersonalLibrary(baseTurn, state, userId, targetMeta, { title });
    }
    const dest = {
      spaceId: targetMeta.spaceId || space?.id || PERSONAL_ID,
      parentId: '',
      pathLabel: destinationPathLabel(state, targetMeta.spaceId || space?.id || PERSONAL_ID, ''),
    };
    const body = '一、背景\n整理自 Agent 对话。\n\n二、要点\n1. 建议新增文件接受后立即生效可检索。\n2. 无待审态。\n3. 目标位置可树选。';
    return baseTurn({
      brandNote: '等待你确认',
      body: '已生成建议新增文件。接受后立即写入所选个人库并可检索。',
      tools: [tool('propose-write', '建议新增文件待确认', 'needs-confirm')],
      suggestCreate: {
        status: 'open',
        kind: 'new-file',
        draftId: `draft-create-${Date.now()}`,
        title,
        typeLabel: '文档',
        body,
        expanded: false,
        destination: dest,
        fileRevise: null,
      },
    });
  }

  // Shared/plaza refusal
  if (/共享库|知识广场|广场/.test(q) && /移动|复制|写入|删除|新建/.test(q)) {
    return baseTurn({
      brandNote: '未能完成操作',
      body: '只能在个人知识库中操作，不能把内容移入或复制到共享库/广场。',
      tools: [tool('move-nodes', '只能操作个人知识库', 'failed')],
    });
  }

  return baseTurn({
    brandNote: '已完成检索与读取',
    body: [
      '我可以在个人知识库里帮你：列出/搜索/打开、新建与上传（预览可选目标位置）、重命名/移动/复制/删除（确认卡）、建议新增文件或内容/建议修订/指定修改、知识冲突检测、收藏与置顶等。',
      '',
      '试试：「列出个人知识库内容」「新建文档「周会纪要」」「删除「临时备忘甲」」「把结论写入知识库」「在「示例文稿」追加一段结论」「把「示例文稿」和「本周要整理的口径」合成一篇」「把「完整的用户使用场景说明」按章节拆成多篇」「建议修订「示例文稿」」「知识冲突检测」。',
    ].join('\n'),
    tools: [tool('list-nodes', '已给出能力说明', 'success')],
  });
}

export function rewriteSuggestRevise(card, feedback) {
  const note = String(feedback || '').trim() || '请写得更短一些';
  return {
    ...card,
    status: 'open',
    changeNote: `已按你的意见调整：${note.slice(0, 40)}。`,
    body: `${card?.body || ''}\n\n——\n按重新生成意见补充：${note}`,
    feedbackOpen: false,
    feedback: '',
  };
}

export function rewriteSuggestMerge(card, feedback, state) {
  const note = String(feedback || '').trim() || '请让合并稿更精炼';
  const sourceIds = (card?.sources || []).map((item) => item.id);
  const sources = sourceIds
    .map((id) => (state?.nodes || []).find((node) => node.id === id && !node.deletedAt))
    .filter(Boolean);
  const generatedBody = sources.length
    ? `${buildMergedBody(sources)}\n\n——\n按重新生成意见：${note}`
    : `${card?.body || ''}\n\n——\n按重新生成意见：${note}`;
  const generatedTitle = sources.length ? `${sources[0].name}（合并稿·重生成）` : (card?.generatedTitle || card?.title);
  const keepTitle = card?.titleDirty || (card?.title && card?.generatedTitle && card.title !== card.generatedTitle);
  return {
    ...card,
    status: 'open',
    body: generatedBody,
    title: keepTitle ? card.title : generatedTitle,
    generatedTitle,
    feedbackOpen: false,
    feedback: '',
    notice: '已按你的意见重生成；你改过的标题与位置设置已保留。',
  };
}

export function rewriteSuggestSplit(card, feedback) {
  const note = String(feedback || '').trim() || '请让各篇更短一些';
  const parts = (card?.parts || []).map((part, index) => ({
    ...part,
    body: `${part.body || ''}\n\n——\n按重新生成意见（第 ${index + 1} 篇）：${note}`,
    // keep title/selected/expanded (N3)
  }));
  return {
    ...card,
    status: 'open',
    parts,
    feedbackOpen: false,
    feedback: '',
    notice: '已按你的意见重生成；你改过的标题、勾选与位置设置已保留。',
    error: '',
  };
}

export function rewriteArchiveDraft(archive, feedback) {
  return rewriteSuggestRevise(archive, feedback);
}

export { nodeRef, pathFor, PERSONAL_ID, PERSONAL_NAME, libraryPath };
