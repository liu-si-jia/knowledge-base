import { originalPosition, libraryType, contentTree } from './access.js';
import { PROTECTED_REVIEW_DOC_IDS, REVIEW_DOC_SAMPLE, REVIEW_LIBRARY_ID, REVIEW_LIBRARY_NAME, toolLabel } from './agentToolCatalog.js';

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

function askWhichPersonalLibrary(baseTurn, state, userId, targetMeta) {
  const options = state.spaces
    .filter((item) => item.kind === 'personal' && !item.deletedAt && (item.ownerId === userId || item.responsibleId === userId))
    .map((item) => ({ id: item.id, name: item.name }));
  return baseTurn({
    brandNote: '等待你确认',
    body: targetMeta.nonPersonal
      ? '写入哪个个人知识库？本轮只能写入个人库。'
      : '写入哪个个人知识库？',
    tools: [tool('propose-write', '需指定个人库', 'needs-confirm')],
    askTargetLibrary: { options },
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

  // Dedup only
  if (/查重/.test(q)) {
    const title = (q.match(/[「"]([^」"]+)[」"]/) || [])[1] || '示例文稿';
    const top = dedupTop3(state, userId, title, title);
    return baseTurn({
      brandNote: '已完成检索与读取',
      body: top.length ? '相似内容 Top 3 如下，点击可打开已生效条目。' : '未发现高度相似的已生效内容。',
      tools: [tool('dedup-search', top.length ? `Top ${top.length}` : '无相似', 'success')],
      dedup: top,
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
          { label: '目标位置', value: libraryPath(space) },
        ],
        primaryLabel: '创建',
        payload: { type: 'create-doc', name, spaceId: space?.id || PERSONAL_ID, parentId: '', format: 'doc' },
      },
    });
  }

  if (/建文件夹|新建文件夹|创建文件夹/.test(q)) {
    const name = (q.match(/[「"]([^」"]+)[」"]/) || [])[1] || '会议纪要';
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
          { label: '目标位置', value: libraryPath(space) },
        ],
        primaryLabel: '创建',
        payload: { type: 'create-folder', name, spaceId: space?.id || PERSONAL_ID, parentId: '' },
      },
    });
  }

  if (/上传/.test(q) && !/附件/.test(q)) {
    const fileName = (q.match(/[「"]([^」"]+)[」"]/) || [])[1] || '会议纪要.pdf';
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
          { label: '目标位置', value: libraryPath(space) },
        ],
        primaryLabel: '上传',
        payload: { type: 'upload-files', name: fileName, spaceId: space?.id || PERSONAL_ID, parentId: '', sizeLabel: '248 KB' },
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
    const name = (q.match(/[「"]([^」"]+)[」"]/) || [])[1] || '临时备忘库';
    const target = state.spaces.find((item) => !item.deletedAt && item.kind === 'personal' && item.name === name && item.id !== PERSONAL_ID && item.id !== REVIEW_LIBRARY_ID);
    return baseTurn({
      brandNote: '等待你确认',
      body: '删除知识库为危险操作，确认后库及内容进入回收站。',
      tools: [tool('delete-library', '待你确认', 'needs-confirm')],
      opConfirm: {
        toolId: 'delete-library',
        danger: true,
        dangerText: '删除后知识库将进入回收站，可在回收站恢复。',
        title: `删除知识库「${name}」？`,
        items: [{ name }],
        primaryLabel: '删除',
        payload: { type: 'delete-library', spaceId: target?.id || '', name },
      },
    });
  }

  // Rename
  if (/重命名|改名/.test(q)) {
    const target = note || nodes.find((node) => node.type !== 'folder');
    const newName = (q.match(/为[「"]([^」"]+)[」"]/) || q.match(/改成[「"]([^」"]+)[」"]/) || [])[1] || '本周口径草稿';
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
    const names = [...q.matchAll(/[「"]([^」"]+)[」"]/g)].map((match) => match[1]);
    let items = names.map((name) => findByName(nodes, name)).filter(Boolean);
    if (!items.length && /两|2|三|3/.test(q) && temps.length) items = temps.slice(0, /三|3/.test(q) ? 3 : 2);
    if (!items.length && note) items = [note];
    if (items.length > 3) {
      return baseTurn({
        brandNote: '未能完成操作',
        body: '一次最多处理 3 条。请拆分后再试。',
        tools: [tool('move-nodes', '超过 3 条', 'failed')],
        splitHint: { max: 3, message: '一次最多处理 3 条，请拆分后再试。' },
      });
    }
    const destName = names.find((name) => name === '会议纪要') || '会议纪要';
    const dest = folder || { id: '', name: destName };
    return baseTurn({
      brandNote: '等待你确认',
      body: '确认前位置不会变化。',
      tools: [tool('move-nodes', '待你确认', 'needs-confirm')],
      opConfirm: {
        toolId: 'move-nodes',
        danger: false,
        title: items.length > 1 ? `移动 ${items.length} 项到「${dest.name}」？` : `移动「${items[0].name}」到「${dest.name}」？`,
        items: items.map((item) => ({ id: item.id, name: item.name })),
        impact: `目标：${libraryPath(space, dest.name)}`,
        primaryLabel: '确认',
        payload: {
          type: 'move-nodes',
          nodeIds: items.map((item) => item.id),
          spaceId: space?.id || PERSONAL_ID,
          parentId: dest.id || '',
          parentName: dest.name,
        },
      },
    });
  }

  if (/复制/.test(q)) {
    const target = note || nodes.find((node) => node.type !== 'folder');
    if (!target) {
      return baseTurn({ brandNote: '未能完成操作', body: '没有可复制的对象。', tools: [tool('copy-nodes', '失败', 'failed')] });
    }
    return baseTurn({
      brandNote: '等待你确认',
      body: '确认前不会生成副本。',
      tools: [tool('copy-nodes', '待你确认', 'needs-confirm')],
      opConfirm: {
        toolId: 'copy-nodes',
        danger: false,
        title: `复制「${target.name}」？`,
        items: [{ id: target.id, name: target.name }],
        impact: `副本将放在 ${libraryPath(space)}`,
        primaryLabel: '确认',
        payload: { type: 'copy-nodes', nodeIds: [target.id], spaceId: space?.id || PERSONAL_ID, parentId: '' },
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

  // Restore
  if (/恢复/.test(q)) {
    const deleted = state.nodes.filter((node) => node.deletedAt && node.spaceId === (space?.id || PERSONAL_ID));
    const target = deleted[0];
    if (!target) {
      return baseTurn({
        brandNote: '未能完成操作',
        body: '回收站里还没有可恢复的内容。请先通过删除确认造一条样例（恢复示例不会生成回收站条目）。',
        tools: [tool('restore-nodes', '回收站为空', 'failed')],
      });
    }
    const restorePath = target.originalLocation || libraryPath(space);
    return baseTurn({
      brandNote: '等待你确认',
      body: '确认前回收站条目仍在，个人库列表不变。',
      tools: [tool('restore-nodes', '待你确认', 'needs-confirm')],
      opConfirm: {
        toolId: 'restore-nodes',
        danger: false,
        title: `恢复「${target.name}」？`,
        items: [{ id: target.id, name: target.name }],
        restoreTo: restorePath,
        primaryLabel: '确认',
        payload: { type: 'restore-nodes', nodeId: target.id },
      },
    });
  }

  // Permanent delete
  if (/永久删除|彻底删除/.test(q)) {
    const deleted = state.nodes.filter((node) => node.deletedAt && node.spaceId === (space?.id || PERSONAL_ID));
    const target = deleted[0];
    if (!target) {
      return baseTurn({
        brandNote: '未能完成操作',
        body: '回收站里还没有可永久删除的内容。请先造一条删除样例。',
        tools: [tool('permanent-delete', '回收站为空', 'failed')],
      });
    }
    return baseTurn({
      brandNote: '等待你确认',
      body: '永久删除后不可恢复。',
      tools: [tool('permanent-delete', '待你确认', 'needs-confirm')],
      opConfirm: {
        toolId: 'permanent-delete',
        danger: true,
        dangerText: '永久删除后不可恢复。',
        title: `永久删除「${target.name}」？`,
        items: [{ id: target.id, name: target.name }],
        primaryLabel: '永久删除',
        payload: { type: 'permanent-delete', nodeId: target.id },
      },
    });
  }

  // File-type revise explanation path
  // Demo path has no replaceNodeId / no source PDF node — creates a new structured doc on confirm.
  if (/文件型|覆盖原文件|PDF|PPT/.test(q) && /修订|写入|覆盖/.test(q)) {
    if (!targetMeta.asked || targetMeta.nonPersonal) {
      return askWhichPersonalLibrary(baseTurn, state, userId, targetMeta);
    }
    const draftId = `draft-${Date.now()}`;
    const title = '会议纪要（结构化修订稿）';
    const summary = '将 PDF/PPT 修订说明整理为在线结构化文稿。本轮无原文件样例，确认后新建文稿，未覆盖原文件（演示说明、未实删文件）。';
    const body = '演示说明：本轮不预置「季度汇报.pdf」样例，确认后将新建结构化文稿，不会覆盖或删除任何原 PDF/PPT。\n\n一、结论\n二、待办';
    const top = dedupTop3(state, userId, title, body);
    const targetSpaceId = targetMeta.spaceId || space?.id || PERSONAL_ID;
    const targetSpace = state.spaces.find((item) => item.id === targetSpaceId) || space;
    return baseTurn({
      brandNote: '等待你确认',
      body: '已生成结构化修订稿（待审）。本轮无原 PDF/PPT 样例，确认后新建文稿，未覆盖原文件。',
      tools: [
        tool('dedup-search', `相似 Top ${top.length}`, 'success'),
        tool('propose-write', '已生成结构化修订稿（待审）', 'needs-confirm'),
      ],
      dedup: top,
      archive: {
        draftId,
        status: 'pending',
        title,
        summary,
        body,
        expanded: false,
        source: { label: '对话修订（文件型说明）', excerpt: '无 PDF 样例时的文案演示路径' },
        dedup: top,
        targetSpaceId,
        targetPath: libraryPath(targetSpace),
        fileRevise: { fileName: '季度汇报.pdf' },
        rejectConfirm: false,
        feedbackOpen: false,
        feedback: '',
      },
    });
  }

  // Propose write
  if (/写入|存档|沉淀|提议写入|整理.*进|保存到知识库/.test(q)) {
    // §13 / N1: only default to a library when the composer already @ a personal library.
    // Unmentioned (@ asked === false) or @ non-personal must ask first — never silent-write to space-personal.
    if (!targetMeta.asked || targetMeta.nonPersonal) {
      return askWhichPersonalLibrary(baseTurn, state, userId, targetMeta);
    }

    const aboutSample = /示例文稿/.test(q);
    const title = aboutSample ? '示例文稿 · 修订稿' : ((q.match(/[「"]([^」"]+)[」"]/) || [])[1] || '对话沉淀说明');
    const summary = aboutSample
      ? '根据对话整理的示例文稿修订，确认后写入「原型评审资料」。'
      : '根据当前对话整理的要点，确认后写入个人知识库，方可检索。';
    const body = aboutSample
      ? '供原型评审阅读，非线上帮助中心。\n\n本轮修订要点：\n1. 打回覆盖同一 draftId。\n2. 确认以当时正文为准。\n3. 与问卷卡严格区分。'
      : '一、背景\n整理自 Agent 对话。\n\n二、要点\n1. 个人库操作需确认分级。\n2. 写入先待审。\n3. 生效后方可搜索。';
    const top = dedupTop3(state, userId, title, body);
    const targetSpaceId = aboutSample ? REVIEW_LIBRARY_ID : (targetMeta.spaceId || space?.id || PERSONAL_ID);
    const targetSpace = state.spaces.find((item) => item.id === targetSpaceId) || space;
    const draftId = `draft-${Date.now()}`;
    return baseTurn({
      brandNote: '等待你确认',
      body: '已生成待审稿，并完成查重。请在存档确认卡中确认、打回或拒绝。',
      tools: [
        tool('dedup-search', `相似 Top ${top.length}`, 'success'),
        tool('propose-write', '待审草稿已建立', 'needs-confirm'),
      ],
      dedup: top,
      archive: {
        draftId,
        status: 'pending',
        title,
        summary,
        body,
        expanded: false,
        source: { label: aboutSample ? '示例文稿' : '当前对话', excerpt: q.slice(0, 80) },
        dedup: top,
        targetSpaceId,
        targetPath: libraryPath(targetSpace),
        fileRevise: null,
        rejectConfirm: false,
        feedbackOpen: false,
        feedback: '',
        replaceNodeId: aboutSample ? REVIEW_DOC_SAMPLE : '',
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
      '我可以在个人知识库里帮你：列出/搜索/打开、新建与上传（先预览）、重命名/移动/复制/删除（确认卡）、提议写入（存档确认）、查重、收藏与置顶等。',
      '',
      '试试：「列出个人知识库内容」「新建文档「周会纪要」」「删除「临时备忘甲」」「把结论写入知识库」「删掉那个文件」。',
    ].join('\n'),
    tools: [tool('list-nodes', '已给出能力说明', 'success')],
  });
}

export function rewriteArchiveDraft(archive, feedback) {
  const note = String(feedback || '').trim() || '请写得更短一些';
  return {
    ...archive,
    status: 'pending',
    title: archive.title.includes('修订') ? archive.title : `${archive.title}（已按意见调整）`,
    summary: `已按你的意见调整：${note.slice(0, 40)}。请再次确认。`,
    body: `${archive.body}\n\n——\n按打回意见补充：${note}`,
    feedbackOpen: false,
    feedback: '',
    rejectConfirm: false,
  };
}

export { nodeRef, pathFor, PERSONAL_ID, PERSONAL_NAME, libraryPath };
