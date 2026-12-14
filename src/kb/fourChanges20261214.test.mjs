import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeState, seedState } from './store.js';
import { createLibrary } from './libraryCreation.js';
import { savePermissionDetails } from './permissionOperations.js';
import { libraryRights } from './access.js';
import { responsibleId } from './ownership.js';
import { normalizeLibraryCover, libraryAiVectorized, DEFAULT_LIBRARY_COVER } from './libraryCovers.js';
import { pendingLibraryTagId } from './libraryCategories.js';

const byId = (state, id) => state.spaces.find(space => space.id === id);
const HINT = '开启后，知识库内容会通过 AI 进行向量化存储，之后可以通过 AI 进行查询。';
const OFF = '已关闭 AI 向量化，该知识库将不能再用 AI 查询。';

test('已上传封面回落到清透之境，normalizeState 会规整', () => {
  assert.deepEqual(normalizeLibraryCover({ kind: 'image', blobId: 'x' }), DEFAULT_LIBRARY_COVER);
  assert.equal(DEFAULT_LIBRARY_COVER.key, 'mist');
  const raw = seedState();
  byId(raw, 'space-handbook').cover = { kind: 'image', blobId: 'old-cover' };
  const state = normalizeState(raw);
  assert.deepEqual(byId(state, 'space-handbook').cover, { kind: 'preset', key: 'mist' });
});

test('AI向量化默认开启，创建与设置可保存开关', () => {
  assert.equal(libraryAiVectorized(undefined), true);
  assert.equal(libraryAiVectorized({}), true);
  assert.equal(libraryAiVectorized({ aiVectorized: false }), false);
  const state = normalizeState(seedState());
  assert.equal(byId(state, 'space-personal').aiVectorized, true);
  const made = createLibrary(state, { name: '向量化关闭库', initializer: 'personal', aiVectorized: false }, state.meId);
  assert.equal(made.library.aiVectorized, false);
  const library = byId(made.state, 'space-handbook');
  const saved = savePermissionDetails(made.state, {
    id: library.id, entity: 'space', name: library.name, description: library.description || '',
    access: library.access, categoryIds: library.categoryIds || [], aiVectorized: false,
  }, state.meId);
  assert.equal(byId(saved, library.id).aiVectorized, false);
});

test('文案与去上传入口存在于源码', () => {
  const meta = readFileSync(new URL('./LibraryMetadata.jsx', import.meta.url), 'utf8');
  const views = readFileSync(new URL('./LibraryViews.jsx', import.meta.url), 'utf8');
  assert.equal(meta.includes(HINT), true);
  assert.equal(meta.includes(OFF), true);
  assert.match(meta, /AI向量化/);
  assert.equal(meta.includes('UploadSimple'), false);
  assert.equal(meta.includes('上传知识库封面'), false);
  assert.equal(meta.includes('支持上传 PNG'), false);
  assert.equal(views.includes('LibraryCoverEditor'), false);
  assert.equal(views.includes('修改背景'), false);
  assert.match(views, /权限管理/);
  assert.match(views, /isOwner/);
  assert.match(views, /canManageLibrary/);
});

test('标签组件保留本次新建未勾选项', () => {
  const source = readFileSync(new URL('./LibraryCategoryField.jsx', import.meta.url), 'utf8');
  assert.match(source, /sessionTags/);
  assert.match(source, /setSessionTags/);
  const pending = pendingLibraryTagId('临时标签');
  assert.equal(pending.startsWith('pending:'), true);
});

test('交付复盘库：周宁可管理但非所有者', () => {
  const state = normalizeState(seedState());
  const space = byId(state, 'space-retro');
  assert.equal(responsibleId(space), 'zhao-heng');
  assert.equal(libraryRights(state, space, 'zhou-ning').manage, true);
  assert.notEqual(responsibleId(space), 'zhou-ning');
  assert.equal(libraryRights(state, space, 'lin-xia').manage, false);
});
