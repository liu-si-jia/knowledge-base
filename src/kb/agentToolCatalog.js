/** 24 Agent tools catalog + labels (design-draft ids, immutable). */
export const AGENT_TOOL_CATALOG = [
  { id: 'list-nodes', name: '列出内容', confirm: 'direct', human: '打开库/文件夹列表' },
  { id: 'search-kb', name: '搜索', confirm: 'direct', human: '全局/目录搜索' },
  { id: 'open-doc', name: '打开内容', confirm: 'direct', human: '打开/查看' },
  { id: 'get-meta', name: '查看详情', confirm: 'direct', human: '详情' },
  { id: 'locate-node', name: '查看所在位置', confirm: 'direct', human: '查看所在位置' },
  { id: 'create-doc', name: '新建文档', confirm: 'preview', human: '新建文档/表格/幻灯片' },
  { id: 'create-folder', name: '建文件夹', confirm: 'preview', human: '新建文件夹' },
  { id: 'create-personal-library', name: '建个人知识库', confirm: 'suggest', human: '新建知识库·个人' },
  { id: 'upload-files', name: '上传', confirm: 'preview', human: '上传文件/文件夹' },
  { id: 'rename-node', name: '重命名', confirm: 'suggest', human: '重命名' },
  { id: 'move-nodes', name: '移动', confirm: 'suggest', human: '移动到' },
  { id: 'copy-nodes', name: '复制', confirm: 'suggest', human: '复制到' },
  { id: 'delete-nodes', name: '删除', confirm: 'must', human: '删除至回收站' },  { id: 'download-node', name: '下载', confirm: 'direct', human: '下载' },
  { id: 'print-node', name: '打印', confirm: 'direct', human: '打印' },
  { id: 'favorite-node', name: '收藏', confirm: 'direct', human: '收藏/取消收藏' },
  { id: 'pin-item', name: '置顶', confirm: 'direct', human: '内容或库置顶' },
  { id: 'update-library', name: '知识库设置', confirm: 'suggest', human: '知识库设置' },  { id: 'propose-write', name: '提议写入', confirm: 'suggest', human: '建议新增文件' },
  { id: 'append-to-doc', name: '文件内追加', confirm: 'suggest', human: '往已有文件追加/插入' },
  { id: 'merge-docs', name: '合并文稿', confirm: 'suggest', human: '合并 2～3 篇' },
  { id: 'split-doc', name: '拆分入库', confirm: 'suggest', human: '一篇拆成多篇新建' },
  { id: 'dedup-search', name: '查重', confirm: 'direct', human: '相似内容检索' },
  { id: 'rewrite-draft', name: '退回重写', confirm: 'direct', human: '重新生成建议稿' },
];

export const AGENT_TOOL_BY_ID = Object.fromEntries(AGENT_TOOL_CATALOG.map((tool) => [tool.id, tool]));

export const REVIEW_LIBRARY_ID = 'space-review-materials';
export const REVIEW_LIBRARY_NAME = '原型评审资料';
export const REVIEW_DOC_TOOL = 'doc-agent-tools-guide';
export const REVIEW_DOC_LOGIC = 'doc-agent-logic-guide';
export const REVIEW_DOC_SCENARIOS = 'doc-agent-scenarios-guide';
export const REVIEW_DOC_SAMPLE = 'doc-agent-sample';

export const PROTECTED_REVIEW_DOC_IDS = new Set([
  REVIEW_DOC_TOOL,
  REVIEW_DOC_LOGIC,
  REVIEW_DOC_SCENARIOS,
]);

export const REVIEW_DOC_TITLES = {
  [REVIEW_DOC_TOOL]: 'Agent工具说明',
  [REVIEW_DOC_LOGIC]: 'Agent逻辑说明',
  [REVIEW_DOC_SCENARIOS]: '完整的用户使用场景说明',
  [REVIEW_DOC_SAMPLE]: '示例文稿',
};

export const REVIEW_BANNER = '供原型评审阅读，非线上帮助中心。';

export function toolLabel(id) {
  return AGENT_TOOL_BY_ID[id]?.name || id;
}
