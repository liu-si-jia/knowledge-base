import test from 'node:test';
import assert from 'node:assert/strict';
import { seedState, normalizeState } from './store.js';
import { documentPageHash, folderSpaceHash, previewHashUrl, openStoredContent } from './documentOpen.js';

const state = normalizeState(seedState());
const userId = 'zhou-ning';

const previousWindow = globalThis.window;
globalThis.window = { location: { href: 'https://liu-si-jia.github.io/knowledge-base/#/home' } };
test.after(() => {
  if (previousWindow === undefined) delete globalThis.window;
  else globalThis.window = previousWindow;
});


test('文件打开地址落在同预览站文档 hash，不指向下载', () => {
  const faq = state.nodes.find((node) => node.id === 'doc-faq');
  const guide = state.nodes.find((node) => node.id === 'doc-guide');
  assert.equal(documentPageHash(state, faq, userId), '/doc/doc-faq?view=shared');
  assert.equal(documentPageHash(state, guide, userId), '/doc/doc-guide?view=shared&folder=folder-guide');
  const url = previewHashUrl('/doc/doc-faq?view=shared');
  assert.equal(url, 'https://liu-si-jia.github.io/knowledge-base/#/doc/doc-faq?view=shared');
  assert.equal(url.includes('download'), false);
});

test('打开文件走新标签且不改当前路由，打开文件夹仍在原页', () => {
  const opened = [];
  const blocked = [];
  let route = '#/home';
  const tab = { closed: false, opener: { id: 'origin' } };
  const file = openStoredContent(state, 'doc-faq', userId, {
    go: (path) => { route = path; },
    openWindow: (url, target, features) => {
      opened.push({ url, target, features });
      return tab;
    },
    onBlocked: (url) => blocked.push(url),
  });
  assert.equal(file.kind, 'file');
  assert.equal(file.opened, true);
  assert.equal(route, '#/home');
  assert.equal(opened.length, 1);
  assert.equal(opened[0].target, '_blank');
  assert.equal(opened[0].features, undefined);
  assert.equal(String(opened[0].features || '').includes('noopener'), false);
  assert.match(opened[0].url, /#\/doc\/doc-faq\?view=shared$/);
  assert.equal(tab.opener, null);
  assert.deepEqual(blocked, []);

  const folderRoute = { current: '' };
  const folderBlocked = [];
  const folder = openStoredContent(state, 'folder-guide', userId, {
    go: (path) => { folderRoute.current = path; },
    openWindow: () => {
      throw new Error('folders must not open a tab');
    },
    onBlocked: (url) => folderBlocked.push(url),
  });
  assert.equal(folder.kind, 'folder');
  assert.equal(folderRoute.current, folderSpaceHash(state, state.nodes.find((node) => node.id === 'folder-guide'), userId));
  assert.deepEqual(folderBlocked, []);
});

test('弹出窗口被拦截时不改当前页路由，并调用 onBlocked', () => {
  let route = '#/home';
  const blocked = [];
  const result = openStoredContent(state, 'doc-faq', userId, {
    go: (path) => { route = path; },
    openWindow: () => null,
    onBlocked: (url) => blocked.push(url),
  });
  assert.equal(result.opened, false);
  assert.equal(result.kind, 'file');
  assert.equal(route, '#/home');
  assert.equal(blocked.length, 1);
  assert.match(blocked[0], /#\/doc\/doc-faq\?view=shared$/);
});
