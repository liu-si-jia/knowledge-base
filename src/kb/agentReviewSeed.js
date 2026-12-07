import {
  REVIEW_BANNER, REVIEW_DOC_LOGIC, REVIEW_DOC_SAMPLE, REVIEW_DOC_SCENARIOS, REVIEW_DOC_TOOL,
  REVIEW_DOC_TITLES, REVIEW_LIBRARY_ID, REVIEW_LIBRARY_NAME, AGENT_TOOL_CATALOG,
} from './agentToolCatalog.js';

function daysAgo(days) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString();
}

function toolsTable() {
  const lines = ['标识 | 中文名 | 确认方式 | 对应人操作', '--- | --- | --- | ---'];
  for (const tool of AGENT_TOOL_CATALOG) {
    const level = ({
      direct: '直接执行',
      preview: '先预览再执行',
      suggest: '建议确认',
      must: '必须确认',
      archive: '存档确认卡',
    })[tool.confirm] || tool.confirm;
    lines.push(`${tool.id} | ${tool.name} | ${level} | ${tool.human}`);
  }
  return lines.join('\n');
}

export function reviewLibrarySeed(ownerId = 'zhou-ning') {
  const space = {
    id: REVIEW_LIBRARY_ID,
    kind: 'personal',
    name: REVIEW_LIBRARY_NAME,
    description: '供原型评审阅读的说明与示例，不进正式导航推荐位',
    ownerId,
    creatorId: ownerId,
    responsibleId: ownerId,
    ownership: 'personal',
    icon: { kind: 'preset', key: 'notes' },
    cover: { kind: 'preset', key: 'mist' },
    categoryIds: [],
    access: { subjects: [] },
    members: [],
    prototypeReview: true,
    updatedAt: daysAgo(0),
  };

  const docs = [
    {
      id: REVIEW_DOC_TOOL,
      spaceId: REVIEW_LIBRARY_ID,
      parentId: '',
      type: 'doc',
      format: 'doc',
      name: REVIEW_DOC_TITLES[REVIEW_DOC_TOOL],
      body: [
        REVIEW_BANNER,
        '',
        '## 入口',
        '仅侧栏「问 AI」#/ask 的 Agent 模式提供库内操作工具；问答模式不承担这些工具，也不走提议写入。',
        '',
        '## 对象范围',
        '只操作个人知识库。不把内容移入或复制到共享库 / 知识广场。',
        '',
        '## 24 工具表',
        toolsTable(),
        '',
        '## 三写入工具',
        '- propose-write：产出待审草稿，须人在存档确认卡确认后才生效。',
        '- dedup-search：查相似已生效内容 Top 3，不直接改稿。',
        '- rewrite-draft：打回后覆盖同一 draftId，回到待审。',
        '不提供直接覆盖已生效正文的 Agent 工具。',
        '',
        '## 作曲器附件 ≠ upload-files',
        'Agent 模式作曲器里的附件/图片只是对话输入，不等于库内 upload-files 成功写入。',
      ].join('\n'),
      ownerId,
      creatorId: ownerId,
      responsibleId: ownerId,
      ownership: 'personal',
      favorite: false,
      updatedAt: daysAgo(0),
      deletedAt: '',
      prototypeReview: true,
    },
    {
      id: REVIEW_DOC_LOGIC,
      spaceId: REVIEW_LIBRARY_ID,
      parentId: '',
      type: 'doc',
      format: 'doc',
      name: REVIEW_DOC_TITLES[REVIEW_DOC_LOGIC],
      body: [
        REVIEW_BANNER,
        '',
        '## 范围',
        '- 只做个人知识库。',
        '- 只在 #/ask Agent 模式；文档页/主页问 AI 抽屉、问答模式本轮不改，不承担库内工具与提议写入。',
        '',
        '## 写入三态',
        '- 待审：propose-write 后；不可检索。',
        '- 已生效：你确认后写回现行源；可检索。',
        '- 已拒绝：你拒绝后；不可检索。',
        '',
        '## 覆盖规则',
        '- 打回：覆盖同一 draftId，状态回到待审，再确认；不是把旧稿移入已拒绝再另建。',
        '- 文件型：确认后用结构化文稿覆盖原件，原 PDF/PPT 不再保留（本轮可不预置 PDF 样例）。',
        '- 确认卡内修改：以确认当时正文为准。',
        '',
        '## 防混用',
        '- 存档确认卡 / 操作确认卡 ≠ 竞品分析问卷卡。',
        '- 待审草稿 ≠ creationDraft 新建草稿。',
        '- 划词/人手编辑即时保存 ≠ Agent 待审确认；文案互不引用对方状态。',
        '',
        '## 其它已拍板要点',
        '- 查重 Top 3 在对话和存档确认卡都展示。',
        '- 含混指称先追问并列候选。',
        '- 批量一次最多 2–3 条；超限提示拆分。',
        '- propose-write 默认当前 @ 的个人库；未指定或不是个人库时先问。',
        '- 过长文档先返回前段，再分段继续取。',
      ].join('\n'),
      ownerId,
      creatorId: ownerId,
      responsibleId: ownerId,
      ownership: 'personal',
      favorite: false,
      updatedAt: daysAgo(0),
      deletedAt: '',
      prototypeReview: true,
    },
    {
      id: REVIEW_DOC_SCENARIOS,
      spaceId: REVIEW_LIBRARY_ID,
      parentId: '',
      type: 'doc',
      format: 'doc',
      name: REVIEW_DOC_TITLES[REVIEW_DOC_SCENARIOS],
      body: [
        REVIEW_BANNER,
        '',
        '主演示场默认「周宁的个人知识库」(space-personal)。说明类文档在「原型评审资料」。',
        '',
        '## S1 读类直出',
        '你说：列出个人知识库内容 / 搜索本周 / 打开某篇。→ Agent：工具轨 + 结果回显，无确认卡。→ 在对话中观察结果。',
        '',
        '## S2 新建预览',
        '你说：新建文档「周会纪要」。→ 预览块。→ 点创建。→ 个人库列表出现该文档。',
        '',
        '## S3 操作确认（移动/重命名）',
        '你说：重命名或移动。→ 操作确认卡。→ 取消则不变；确认后列表回写。',
        '',
        '## S4 确认（存档写入）',
        '你说：把结论写入知识库。→ 查重 Top 3 + 存档确认卡。→ 确认写入。→ 已生效可搜索。可用「示例文稿」相关内容演示。',
        '',
        '## S5 打回',
        '存档卡点打回 → 填意见 → 同一 draftId 内容被覆盖仍待审 → 再确认才生效。',
        '',
        '## S6 拒绝',
        '存档卡拒绝 → 已拒绝不可检索。',
        '',
        '## S7 批量',
        '一次 2 或 3 条移动/删除 → 确认卡列出全部名称 → 确认后列表/回收站正确；>3 时先拆分提示。',
        '',
        '## S8 含混指称',
        '你说：删掉那个文件。→ 候选列表。→ 选中前无删除确认卡 → 选中后再出确认卡。',
        '',
        '## S9 删除→回收站→恢复/永久删除',
        '先造样例（删除确认或人侧删除；恢复示例不会生成回收站样例）。→ #/recycle 可见。→ 恢复卡含「恢复到：{路径}」或永久删除危险确认。',
        '',
        '## S10 文件型覆盖说明',
        '无 PDF 样例时可用文案路径说明：确认后结构化文稿覆盖原件，原文件不保留。',
        '',
        '与问卷卡 / 新建草稿 / 划词即时写的区分见 Agent逻辑说明「防混用」。',
      ].join('\n'),
      ownerId,
      creatorId: ownerId,
      responsibleId: ownerId,
      ownership: 'personal',
      favorite: false,
      updatedAt: daysAgo(0),
      deletedAt: '',
      prototypeReview: true,
    },
    {
      id: REVIEW_DOC_SAMPLE,
      spaceId: REVIEW_LIBRARY_ID,
      parentId: '',
      type: 'doc',
      format: 'doc',
      name: REVIEW_DOC_TITLES[REVIEW_DOC_SAMPLE],
      body: [
        REVIEW_BANNER,
        '',
        '这篇「示例文稿」专供存档确认与打回演示，不是三篇说明之一。',
        '可在 Agent 模式说「把对示例文稿的修订写入知识库」走提议写入 → 待审 → 打回/确认。',
        '需要回收站样例时，可先复制本篇再删除副本，避免误删三篇说明。',
      ].join('\n'),
      ownerId,
      creatorId: ownerId,
      responsibleId: ownerId,
      ownership: 'personal',
      favorite: false,
      updatedAt: daysAgo(0),
      deletedAt: '',
      prototypeReview: true,
    },
  ];

  return { space, docs };
}

export function ensureReviewMaterials(state, ownerId = state.meId || 'zhou-ning') {
  const { space, docs } = reviewLibrarySeed(ownerId);
  const spaces = [...(state.spaces || [])];
  const nodes = [...(state.nodes || [])];
  const spaceIndex = spaces.findIndex((item) => item.id === REVIEW_LIBRARY_ID);
  if (spaceIndex < 0) spaces.push(space);
  else if (spaces[spaceIndex].deletedAt) spaces[spaceIndex] = { ...spaces[spaceIndex], deletedAt: '' };
  for (const doc of docs) {
    const index = nodes.findIndex((item) => item.id === doc.id);
    if (index < 0) nodes.push(doc);
    else if (nodes[index].deletedAt) nodes[index] = { ...nodes[index], deletedAt: '' };
  }
  return { ...state, spaces, nodes };
}
