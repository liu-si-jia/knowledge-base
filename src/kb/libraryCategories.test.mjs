import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { TextDecoder, TextEncoder } from 'node:util';
import { JSDOM } from 'jsdom';
import { normalizeState, seedState } from './store.js';
import { createLibrary } from './libraryCreation.js';
import { savePermissionDetails } from './permissionOperations.js';
import { librariesForView, libraryRights } from './access.js';
import { accessFromSubjects, initialAccess } from './permissions.js';
import { searchKnowledge } from './knowledgeSearch.js';
import { didShareLibrary } from './sharing.js';
import {
  SEED_LIBRARY_CATEGORY_IDS, assertLibraryCategoryIds, librariesInList, libraryCategoryIds,
  libraryCategoryNames, listLibraryTags, libraryTagFilters, pendingLibraryTagId,
} from './libraryCategories.js';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const person = (id, role) => ({ type: 'person', id, role });
const byId = (state, id) => state.spaces.find(space => space.id === id);
const tree = state => state.nodes.map(node => [node.id, node.name, node.parentId || '', node.spaceId, node.deletedAt || '']);
const viewers = state => Object.fromEntries(state.members.map(member => [member.id, librariesForView(state, member.id).map(space => space.id)]));
const settings = (state, library, categoryIds, userId) => savePermissionDetails(state, {
  id: library.id, entity: 'space', name: library.name, description: library.description || '', access: library.access, categoryIds,
  expectedCategories: JSON.stringify(libraryCategoryIds(library, state)),
}, userId);

test('标签池按个人/共享/广场隔离，字段只挂在知识库上', () => {
  const state = normalizeState(seedState());
  assert.deepEqual(listLibraryTags(state, 'shared').map(tag => tag.name), ['制度规范', '项目资料']);
  assert.deepEqual(listLibraryTags(state, 'plaza').map(tag => tag.name), ['制度规范', '培训学习']);
  assert.deepEqual(listLibraryTags(state, 'personal', 'zhou-ning'), []);
  assert.deepEqual(listLibraryTags(state, 'personal', 'chen-ke').map(tag => tag.name), ['培训学习']);
  assert.notEqual(
    listLibraryTags(state, 'shared').find(tag => tag.name === '制度规范').id,
    listLibraryTags(state, 'plaza').find(tag => tag.name === '制度规范').id,
  );
  for (const [id, categoryIds] of Object.entries(SEED_LIBRARY_CATEGORY_IDS)) assert.deepEqual(byId(state, id).categoryIds, categoryIds, id);
  assert.equal(state.nodes.some(node => Object.prototype.hasOwnProperty.call(node, 'categoryIds')), false);
  assert.equal(state.spaces.some(space => space.category === 'policy' || space.categoryIds?.includes('未分类')), false);
  assert.equal(readFileSync(new URL('../../public/product-introduction.html', import.meta.url), 'utf8').includes('制度规范'), false);
  const app = readFileSync(new URL('./KnowledgeApp.jsx', import.meta.url), 'utf8');
  assert.equal(app.includes('params.get("category")') || app.includes("params.get('category')"), false);
  assert.deepEqual(libraryTagFilters(state, 'shared', 'zhou-ning').map(item => item.name), ['全部标签', '制度规范', '项目资料', '未分类']);
});

test('缺字段按样本回填，旧固定分类 id 映射到对应范围标签，非法 id 丢弃', () => {
  const raw = seedState();
  delete byId(raw, 'space-plaza').categoryIds;
  byId(raw, 'space-handbook').categoryIds = [];
  byId(raw, 'space-retro').categoryIds = ['training', 'nope', 'policy', 'policy'];
  byId(raw, 'space-personal').categoryIds = ['未分类', '制度规范'];
  byId(raw, 'space-chen-personal').categoryIds = ['training'];
  raw.spaces.push({ id: 'user-lib', kind: 'shared', name: '用户库', ownerId: 'zhou-ning', access: { subjects: [] }, members: [] });
  // Simulate pre-tag cache that still stores legacy fixed-category ids.
  raw.libraryTags = undefined;
  byId(raw, 'space-company-share').categoryIds = ['policy', 'project'];
  const state = normalizeState(raw);
  assert.deepEqual(libraryCategoryNames(byId(state, 'space-plaza'), state), ['制度规范', '培训学习']);
  assert.deepEqual(byId(state, 'space-handbook').categoryIds, []);
  assert.deepEqual(libraryCategoryNames(byId(state, 'space-retro'), state), ['制度规范', '培训学习']);
  assert.deepEqual(byId(state, 'space-personal').categoryIds, []);
  assert.deepEqual(byId(state, 'user-lib').categoryIds, []);
  assert.deepEqual(libraryCategoryNames(byId(state, 'space-chen-personal'), state), ['培训学习']);
  assert.deepEqual(libraryCategoryNames(byId(state, 'space-company-share'), state), ['制度规范', '项目资料']);
  const restored = normalizeState(seedState());
  for (const [id, categoryIds] of Object.entries(SEED_LIBRARY_CATEGORY_IDS)) assert.deepEqual(byId(restored, id).categoryIds, categoryIds, id);
});

test('新建与设置可读写当前范围标签，跨范围标签不能保存，可新建标签', () => {
  const state = normalizeState(seedState());
  const before = structuredClone(state);
  assert.throws(() => createLibrary(state, { name: '非法标签', initializer: 'personal', categoryIds: ['ltag-shared-policy'] }, state.meId), /可选名单/);
  assert.throws(() => assertLibraryCategoryIds(['自定义分类'], state, 'shared', state.meId), /可选名单/);
  assert.deepEqual(state, before);
  const made = createLibrary(state, {
    name: '多标签库',
    initializer: 'shared',
    access: accessFromSubjects(state, [person('chen-ke', 'viewer')]),
    categoryIds: ['ltag-shared-policy', pendingLibraryTagId('共享共建')],
  }, state.meId);
  assert.deepEqual(libraryCategoryNames(made.library, made.state), ['制度规范', '共享共建']);
  assert.ok(listLibraryTags(made.state, 'shared').some(tag => tag.name === '共享共建'));
  assert.equal(listLibraryTags(made.state, 'plaza').some(tag => tag.name === '共享共建'), false);
  const blank = createLibrary(state, { name: '不选标签', initializer: 'personal', access: initialAccess(state, 'personal') }, state.meId);
  assert.deepEqual(blank.library.categoryIds, []);
  const handbook = byId(state, 'space-handbook');
  const renamed = savePermissionDetails(state, { id: handbook.id, entity: 'space', name: '产品手册库改名', description: handbook.description, access: handbook.access }, state.meId);
  assert.deepEqual(byId(renamed, 'space-handbook').categoryIds, ['ltag-shared-policy']);
  assert.throws(() => settings(state, handbook, ['项目资料'], state.meId), /可选名单|格式/);
  assert.deepEqual(state, before);
});

test('可管理的人能改交付复盘库标签，低权限不能，且不改变访问与库内位置', () => {
  const state = normalizeState(seedState());
  const retro = byId(state, 'space-retro');
  assert.equal(libraryRights(state, retro, 'zhao-heng').manage, true);
  assert.equal(libraryRights(state, retro, 'zhou-ning').manage, true);
  assert.equal(libraryRights(state, retro, 'lin-xia').manage, false);
  assert.equal(libraryRights(state, retro, 'chen-ke').manage, false);
  const beforeViewers = viewers(state), beforeTree = tree(state);
  assert.throws(() => settings(state, retro, ['ltag-shared-policy'], 'lin-xia'), /管理权限/);
  assert.throws(() => settings(state, retro, [], 'chen-ke'), /管理权限/);
  assert.deepEqual(viewers(state), beforeViewers);
  let next = settings(state, retro, ['ltag-shared-project', pendingLibraryTagId('培训学习')], 'zhou-ning');
  assert.deepEqual(libraryCategoryNames(byId(next, 'space-retro'), next), ['项目资料', '培训学习']);
  assert.equal(byId(next, 'space-retro').kind, 'shared');
  assert.ok(listLibraryTags(next, 'shared').some(tag => tag.name === '培训学习'));
  assert.equal(listLibraryTags(next, 'plaza').some(tag => tag.name === '培训学习' && tag.id === listLibraryTags(next, 'shared').find(item => item.name === '培训学习').id), false);
  next = settings(next, byId(next, 'space-retro'), [], 'zhao-heng');
  assert.deepEqual(byId(next, 'space-retro').categoryIds, []);
  assert.deepEqual(viewers(next), beforeViewers);
  assert.deepEqual(tree(next), beforeTree);
  const stale = JSON.stringify(['ltag-shared-project']);
  assert.throws(() => savePermissionDetails(next, { id: retro.id, entity: 'space', name: retro.name, description: retro.description, access: byId(next, retro.id).access, categoryIds: ['ltag-shared-policy'], expectedCategories: stale }, 'zhou-ning'), /标签已在其他页面变化/);
  assert.deepEqual(byId(next, 'space-retro').categoryIds, []);
});

test('三类列表按各自标签池筛选，多标签库只出现一次，共享页签继续收窄', () => {
  const state = normalizeState(seedState());
  assert.deepEqual(librariesInList(state, 'zhou-ning', 'personal', 'all', 'all').map(space => space.id), ['space-personal', 'space-review-materials']);
  assert.deepEqual(librariesInList(state, 'zhou-ning', 'personal', 'all', 'uncategorized').map(space => space.id), ['space-personal', 'space-review-materials']);
  assert.deepEqual(librariesInList(state, 'zhou-ning', 'personal', 'all', 'ltag-chen-training'), []);
  assert.deepEqual(librariesInList(state, 'chen-ke', 'personal', 'all', 'ltag-chen-training').map(space => space.id), ['space-chen-personal']);
  assert.deepEqual(librariesInList(state, 'zhou-ning', 'shared', 'all', 'ltag-shared-policy').map(space => space.id), ['space-handbook', 'space-company-share']);
  assert.deepEqual(librariesInList(state, 'zhou-ning', 'shared', 'all', 'ltag-shared-project').map(space => space.id), ['space-retro', 'space-company-share']);
  assert.equal(librariesInList(state, 'zhou-ning', 'shared', 'all', 'ltag-shared-project').filter(space => space.id === 'space-company-share').length, 1);
  assert.deepEqual(librariesInList(state, 'zhou-ning', 'shared', 'joined', 'ltag-shared-policy').map(space => space.id), ['space-company-share']);
  assert.equal(didShareLibrary(state, byId(state, 'space-handbook'), 'zhou-ning'), false);
  assert.deepEqual(librariesInList(state, 'zhou-ning', 'shared', 'created', 'ltag-shared-policy'), []);
  assert.deepEqual(librariesInList(state, 'zhou-ning', 'shared', 'all', 'ltag-plaza-training'), []);
  assert.deepEqual(librariesInList(state, 'zhou-ning', 'plaza', 'all', 'ltag-plaza-policy').map(space => space.id), ['space-plaza']);
  assert.deepEqual(librariesInList(state, 'zhou-ning', 'plaza', 'all', 'ltag-shared-project'), []);
  for (const section of ['personal', 'shared', 'plaza']) assert.equal(librariesInList(state, 'zhou-ning', section, 'all', 'ltag-shared-policy').every(space => space.kind === section), true);
  assert.equal(searchKnowledge(state, state.meId, '制度规范').some(row => row.kind === 'library'), false);
  assert.equal(searchKnowledge(state, state.meId, '产品手册库').some(row => row.id === 'space-handbook'), true);
});

function installBrowser() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost:5173/knowledge-base-prototype/#/home', pretendToBeVisual: true, runScripts: 'dangerously' });
  const { window } = dom;
  window.TextEncoder = TextEncoder;
  window.TextDecoder = TextDecoder;
  window.MessageChannel = class { constructor() { this.port1 = { onmessage: null, postMessage: data => queueMicrotask(() => this.port2.onmessage?.({ data })), close() {}, start() {} }; this.port2 = { onmessage: null, postMessage: data => queueMicrotask(() => this.port1.onmessage?.({ data })), close() {}, start() {} }; } };
  window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.IS_REACT_ACT_ENVIRONMENT = true;
  window.HTMLElement.prototype.scrollIntoView = () => {};
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });
  return dom;
}

async function boot(dom) {
  const result = await esbuild.build({
    stdin: {
      contents: `export { KnowledgeApp } from './src/kb/KnowledgeApp.jsx'; export { createElement, act } from 'react'; export { createRoot } from 'react-dom/client';`,
      resolveDir: new URL('../..', import.meta.url).pathname,
      sourcefile: 'library-category-harness.js',
    },
    bundle: true, format: 'iife', globalName: 'CategoryHarness', platform: 'browser', jsx: 'automatic', write: false,
    define: { 'process.env.NODE_ENV': '"test"', 'import.meta.env.BASE_URL': '"/knowledge-base-prototype/"' },
    plugins: [{ name: 'css-stub', setup(build) { build.onLoad({ filter: /\.css$/ }, () => ({ contents: 'export default {}', loader: 'js' })); } }],
  });
  dom.window.eval(result.outputFiles[0].text);
  return dom.window.CategoryHarness;
}

const click = async (api, element) => { await api.act(async () => { element.click(); await new Promise(resolve => setTimeout(resolve, 0)); }); };
const cards = document => [...document.querySelectorAll('[aria-label^="打开知识库 "]')].map(button => ({
  name: button.querySelector('strong')?.textContent || '',
  categories: [...button.querySelectorAll('[role="listitem"]')].map(item => item.textContent),
}));
const checkedCategory = document => document.querySelector('.library-category-filter input:checked')?.nextElementSibling?.textContent || '';
const chooseCategory = async (api, document, name) => {
  const input = [...document.querySelectorAll('.library-category-filter input')].find(item => item.nextElementSibling?.textContent === name);
  assert.ok(input, name);
  await click(api, input);
};
const chooseScope = async (api, document, name) => { await click(api, [...document.querySelectorAll('.knowledge-scope-tabs button')].find(button => button.textContent === name)); };
const go = async (api, document, title) => { await click(api, document.querySelector(`button[title="${title}"]`)); };
const visit = async (api, hash) => { await api.act(async () => { api.dom.window.location.hash = hash; await new Promise(resolve => setTimeout(resolve, 0)); }); };
const switchIdentity = async (api, value) => {
  const select = api.dom.window.document.querySelector('[aria-label="当前身份"]');
  await api.act(async () => { select.value = value; select.dispatchEvent(new api.dom.window.Event('change', { bubbles: true })); });
};
const typeIn = async (api, input, value) => {
  const setter = Object.getOwnPropertyDescriptor(api.dom.window.HTMLInputElement.prototype, 'value').set;
  await api.act(async () => { setter.call(input, value); input.dispatchEvent(new api.dom.window.Event('input', { bubbles: true })); });
};
const optionNames = dialog => [...dialog.querySelectorAll('.library-category-options span')].map(item => item.textContent);
const createTag = async (api, dialog, name) => {
  if (!dialog.querySelector('[aria-label="新标签名称"]')) await click(api, dialog.querySelector('button[aria-label="新建标签"]'));
  await typeIn(api, dialog.querySelector('[aria-label="新标签名称"]'), name);
  await api.act(async () => { dialog.querySelector('[aria-label="新标签名称"]').dispatchEvent(new api.dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
};

test.describe('知识库标签界面', { timeout: 180000 }, () => {
  let api;
  test.before(async () => { const dom = installBrowser(); api = { ...await boot(dom), dom }; });
  test.afterEach(async () => { if (api?.root) { await api.act(async () => api.root.unmount()); api.root = null; } });

  async function mount(hash) {
    const { window } = api.dom;
    window.localStorage.clear();
    window.location.hash = hash;
    const previous = window.document.getElementById('root');
    const host = window.document.createElement('div');
    host.id = 'root';
    previous.replaceWith(host);
    const root = api.createRoot(host);
    await api.act(async () => { root.render(api.createElement(api.KnowledgeApp)); });
    api.root = root;
    return window.document;
  }

  test('三类列表筛选、卡片、空态、身份与路由', async () => {
    const personal = await mount('#/personal');
    assert.deepEqual([...personal.querySelectorAll('.library-category-filter label span')].map(item => item.textContent), ['全部标签', '未分类']);
    assert.equal(checkedCategory(personal), '全部标签');
    assert.deepEqual(cards(personal), [{ name: '周宁的个人知识库', categories: [] }, { name: '原型评审资料', categories: [] }]);
    assert.equal(personal.querySelector('[aria-label="打开知识库 周宁的个人知识库"]').textContent.includes('未分类'), false);
    await chooseCategory(api, personal, '未分类');
    assert.deepEqual(cards(personal), [{ name: '周宁的个人知识库', categories: [] }, { name: '原型评审资料', categories: [] }]);
    assert.equal(api.dom.window.location.hash.includes('category'), false);

    await go(api, personal, '共享知识库');
    const shared = api.dom.window.document;
    assert.equal(api.dom.window.location.hash, '#/shared');
    assert.equal(checkedCategory(shared), '全部标签');
    assert.deepEqual([...shared.querySelectorAll('.knowledge-scope-tabs button')].map(button => button.textContent), ['全部', '我共享的', '与我共享']);
    assert.deepEqual(cards(shared).find(card => card.name === '公司协作资料').categories, ['制度规范', '项目资料']);
    await chooseCategory(api, shared, '制度规范');
    assert.deepEqual(cards(shared).map(card => card.name), ['产品手册库', '公司协作资料']);
    await chooseScope(api, shared, '与我共享');
    assert.deepEqual(cards(shared).map(card => card.name), ['公司协作资料']);
    await chooseScope(api, shared, '全部');
    await chooseCategory(api, shared, '项目资料');
    assert.deepEqual(cards(shared).map(card => card.name), ['交付复盘库', '公司协作资料']);
    await chooseScope(api, shared, '我共享的');
    assert.equal(shared.querySelector('.knowledge-empty strong').textContent, '当前范围内没有属于该标签的知识库');
    await chooseScope(api, shared, '全部');
    await chooseCategory(api, shared, '制度规范');
    assert.ok(cards(shared).some(card => card.name === '产品手册库'));
    await switchIdentity(api, 'zhao-heng');
    assert.equal(checkedCategory(shared), '制度规范');
    await chooseCategory(api, shared, '项目资料');
    await switchIdentity(api, 'zhou-ning');
    assert.equal(checkedCategory(shared), '项目资料');
    assert.deepEqual(cards(shared).map(card => card.name), ['交付复盘库', '公司协作资料']);

    await go(api, shared, '知识广场');
    const plaza = api.dom.window.document;
    assert.equal(checkedCategory(plaza), '全部标签');
    assert.deepEqual(cards(plaza), [{ name: '组织知识广场', categories: ['制度规范', '培训学习'] }]);
    await chooseCategory(api, plaza, '培训学习');
    await go(api, plaza, '个人知识库');
    assert.equal(checkedCategory(api.dom.window.document), '全部标签');

    await go(api, api.dom.window.document, '主页');
    const home = api.dom.window.document;
    assert.equal(home.querySelector('.library-category-filter'), null);
    assert.equal(home.querySelector('.library-wide-grid'), null);
    assert.deepEqual([...home.querySelectorAll('[role="tablist"] button')].map(button => button.textContent), ['最近', '收藏', '与我共享', '我共享的']);
    assert.equal(home.body.textContent.includes('制度规范'), false);

    await go(api, home, '回收站');
    assert.equal(api.dom.window.document.querySelector('.library-category-filter'), null);
    assert.equal(api.dom.window.document.body.textContent.includes('制度规范'), false);

    await go(api, api.dom.window.document, '共享知识库');
    const search = api.dom.window.document.querySelector('[aria-label="全局搜索"]');
    await typeIn(api, search, '制度规范');
    const results = api.dom.window.document.querySelector('[aria-label="全局搜索结果"]');
    assert.equal(results.textContent.includes('产品手册库'), false);
    assert.match(results.textContent, /没有找到可访问的结果/);
  });

  test('新建、设置、跨池隔离、恢复示例', async () => {
    const document = await mount('#/shared');
    await click(api, document.querySelector('[aria-label="知识库设置 交付复盘库"]'));
    const dialog = document.querySelector('[aria-label="知识库设置"]');
    assert.deepEqual(optionNames(dialog), ['制度规范', '项目资料']);
    assert.equal(dialog.textContent.includes('标签'), true);
    assert.equal(dialog.querySelector('[aria-label="新建标签"]')?.tagName, 'BUTTON');
    assert.equal(dialog.querySelector('[aria-label="新建标签"]').textContent, '+');
    assert.equal(dialog.querySelector('.library-category-create'), null);
    assert.equal(dialog.querySelector('[aria-label="新标签名称"]'), null);
    assert.equal(/共用池|仅自己可见可用/.test(dialog.textContent), false);
    assert.equal([...dialog.querySelectorAll('.library-category-options input')].map(input => input.checked).join(','), 'false,true');
    await createTag(api, dialog, '共享专属标签');
    assert.ok(optionNames(dialog).includes('共享专属标签'));
    await api.act(async () => { dialog.querySelector('button[type="submit"]').click(); await new Promise(resolve => setTimeout(resolve, 80)); });
    assert.equal(document.querySelector('[aria-label="知识库设置"]'), null);
    assert.deepEqual(cards(document).find(card => card.name === '交付复盘库').categories, ['项目资料', '共享专属标签']);
    await chooseCategory(api, document, '共享专属标签');
    assert.deepEqual(cards(document).map(card => card.name), ['交付复盘库']);

    await go(api, document, '知识广场');
    const plaza = api.dom.window.document;
    const plazaFilters = [...plaza.querySelectorAll('.library-category-filter label span')].map(item => item.textContent);
    assert.deepEqual(plazaFilters, ['全部标签', '制度规范', '培训学习', '未分类']);
    assert.equal(plazaFilters.includes('共享专属标签'), false);
    await click(api, [...plaza.querySelectorAll('button')].find(button => button.textContent.includes('新建知识库')));
    const plazaCreate = plaza.querySelector('[aria-label="新建知识库"]');
    assert.deepEqual(optionNames(plazaCreate), ['制度规范', '培训学习']);
    assert.equal(plazaCreate.textContent.includes('共享专属标签'), false);
    await createTag(api, plazaCreate, '广场专属标签');
    assert.ok(optionNames(plazaCreate).includes('广场专属标签'));
    await click(api, plazaCreate.querySelector('.access-close'));
    // discard prompt may appear
    const discard = plaza.querySelector('[aria-label="放弃未保存的更改"], [aria-label*="放弃"]');
    if (discard) {
      const confirmBtn = [...discard.querySelectorAll('button')].find(button => /放弃|确认|离开/.test(button.textContent || ''));
      if (confirmBtn) await click(api, confirmBtn);
    } else {
      const prompt = [...plaza.querySelectorAll('button')].find(button => /放弃|不保存/.test(button.textContent || ''));
      if (prompt) await click(api, prompt);
    }

    await go(api, plaza, '共享知识库');
    assert.equal([...api.dom.window.document.querySelectorAll('.library-category-filter label span')].map(item => item.textContent).includes('广场专属标签'), false);
    const shared = api.dom.window.document;
    await click(api, shared.querySelector('[aria-label="知识库设置 交付复盘库"]'));
    const again = shared.querySelector('[aria-label="知识库设置"]');
    while (again.querySelector('.library-category-options input:checked')) await click(api, again.querySelector('.library-category-options input:checked'));
    await api.act(async () => { again.querySelector('button[type="submit"]').click(); await new Promise(resolve => setTimeout(resolve, 80)); });
    await chooseCategory(api, shared, '未分类');
    assert.deepEqual(cards(shared).find(card => card.name === '交付复盘库').categories, []);
    assert.equal(shared.querySelector('[aria-label="打开知识库 交付复盘库"]').textContent.includes('未分类'), false);

    await switchIdentity(api, 'lin-xia');
    await chooseCategory(api, shared, '未分类');
    assert.equal(shared.querySelector('[aria-label="知识库设置 交付复盘库"]'), null);
    await click(api, shared.querySelector('[aria-label="打开知识库 交付复盘库"]'));
    assert.match(api.dom.window.location.hash, /^#\/space\/space-retro\?view=shared$/);
    const detail = api.dom.window.document.querySelector('.knowledge-library-detail');
    assert.equal(detail.querySelector('.library-category-filter'), null);
    assert.equal(detail.querySelector('.library-card-categories'), null);
    assert.equal(detail.textContent.includes('项目复盘资料'), true);

    await visit(api, '#/home');
    await switchIdentity(api, 'zhou-ning');
    const home = api.dom.window.document;
    await click(api, [...home.querySelectorAll('button')].find(button => button.textContent.includes('新建知识库')));
    const create = home.querySelector('[aria-label="新建知识库"]');
    assert.ok([...create.querySelectorAll('legend')].some(item => item.textContent === '标签'));
    await typeIn(api, create.querySelector('[aria-label="知识库名称"]'), '标签演示库');
    await createTag(api, create, '制度规范');
    await createTag(api, create, '个人周报');
    await api.act(async () => { create.querySelector('button[type="submit"]').click(); await new Promise(resolve => setTimeout(resolve, 80)); });
    assert.match(api.dom.window.location.hash, /^#\/space\/.+\?view=personal$/);
    assert.equal(api.dom.window.document.querySelector('.knowledge-library-detail').textContent.includes('制度规范'), false);
    await visit(api, '#/personal');
    const owned = api.dom.window.document;
    assert.ok([...owned.querySelectorAll('.library-category-filter label span')].map(item => item.textContent).includes('个人周报'));
    await chooseCategory(api, owned, '个人周报');
    assert.deepEqual(cards(owned).map(card => card.name), ['标签演示库']);
    await chooseCategory(api, owned, '制度规范');
    assert.deepEqual(cards(owned), [{ name: '标签演示库', categories: ['制度规范', '个人周报'] }]);

    await go(api, owned, '共享知识库');
    assert.equal([...api.dom.window.document.querySelectorAll('.library-category-filter label span')].map(item => item.textContent).includes('个人周报'), false);

    await click(api, [...api.dom.window.document.querySelectorAll('button')].find(button => button.textContent === '恢复示例'));
    const confirm = api.dom.window.document.querySelector('[aria-label="恢复示例数据"]');
    await click(api, [...confirm.querySelectorAll('button')].find(button => button.textContent === '确认'));
    await go(api, api.dom.window.document, '共享知识库');
    const restored = api.dom.window.document;
    assert.equal(cards(restored).some(card => card.name === '标签演示库'), false);
    assert.deepEqual(cards(restored).find(card => card.name === '交付复盘库').categories, ['项目资料']);
    assert.deepEqual(cards(restored).find(card => card.name === '公司协作资料').categories, ['制度规范', '项目资料']);
    await go(api, restored, '知识广场');
    assert.deepEqual(cards(api.dom.window.document), [{ name: '组织知识广场', categories: ['制度规范', '培训学习'] }]);
  });
});
