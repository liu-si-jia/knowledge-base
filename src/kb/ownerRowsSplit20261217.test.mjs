import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeState, seedState } from './store.js';
import { displayedResponsibles } from './access.js';
import { handoverReason } from './handover.js';
import { responsibleId } from './ownership.js';

function transferVisible(row, protections, allowTransfer=true){
  const hasItemOwnerRow=protections.some(item=>item.sources.includes('本项所有者'));
  return allowTransfer&&(row.sources.includes('本项所有者')||(!hasItemOwnerRow&&row.sources.includes('知识库所有者')));
}

test('同一人拆成两条：本项在前可转交，知识库所有者在后无转交', () => {
  const state = normalizeState(seedState());
  const folder = state.nodes.find(node => node.id === 'folder-guide');
  const library = state.spaces.find(space => space.id === 'space-handbook');
  assert.equal(responsibleId(folder), responsibleId(library));
  const rows = displayedResponsibles(state, folder);
  assert.deepEqual(rows, [
    {id: responsibleId(folder), sources: ['本项所有者']},
    {id: responsibleId(library), sources: ['知识库所有者']},
  ]);
  assert.equal(transferVisible(rows[0], rows), true);
  assert.equal(transferVisible(rows[1], rows), false);
  assert.equal(handoverReason(state, folder.id, 'node', responsibleId(folder)), '');
});

test('非知识库所有者但为本项所有者时，只在本项行显示转交', () => {
  const state = normalizeState(seedState());
  const doc = state.nodes.find(node => node.id === 'doc-guide');
  const library = state.spaces.find(space => space.id === 'space-handbook');
  assert.notEqual(responsibleId(doc), responsibleId(library));
  assert.equal(responsibleId(doc), 'chen-ke');
  assert.equal(responsibleId(library), 'zhou-ning');
  const rows = displayedResponsibles(state, doc);
  assert.deepEqual(rows, [
    {id: 'zhou-ning', sources: ['知识库所有者']},
    {id: 'chen-ke', sources: ['本项所有者']},
  ]);
  assert.equal(transferVisible(rows[0], rows), false);
  assert.equal(transferVisible(rows[1], rows), true);
  assert.equal(handoverReason(state, doc.id, 'node', 'chen-ke'), '');
  assert.equal(handoverReason(state, doc.id, 'node', 'zhou-ning'), '');
});

test('知识库所有者查看他人本项时仍可转交，按钮挂在本项行', () => {
  const state = normalizeState(seedState());
  const doc = state.nodes.find(node => node.id === 'doc-guide');
  const rows = displayedResponsibles(state, doc);
  assert.equal(handoverReason(state, doc.id, 'node', 'zhou-ning'), '');
  assert.equal(transferVisible(rows.find(row => row.sources.includes('本项所有者')), rows), true);
  assert.equal(transferVisible(rows.find(row => row.sources.includes('知识库所有者')), rows), false);
});

test('知识库设置仍只在知识库所有者行显示转交', () => {
  const state = normalizeState(seedState());
  const library = state.spaces.find(space => space.id === 'space-handbook');
  const rows = displayedResponsibles(state, library, 'space');
  assert.deepEqual(rows, [{id: 'zhou-ning', sources: ['知识库所有者']}]);
  assert.equal(transferVisible(rows[0], rows), true);
});

test('源码：同一人拆行，且转交只绑本项或无本项时的知识库行', () => {
  const access = readFileSync(new URL('./access.js', import.meta.url), 'utf8');
  assert.match(access, /libraryId===itemId\)return \[\{id:itemId,sources:\['本项所有者'\]\},\{id:libraryId,sources:\['知识库所有者'\]\}\]/);
  const fields = readFileSync(new URL('./AccessManagerFields.jsx', import.meta.url), 'utf8');
  assert.match(fields, /hasItemOwnerRow/);
  assert.match(fields, /row\.sources\.includes\('本项所有者'\)/);
  assert.match(fields, /!hasItemOwnerRow&&row\.sources\.includes\('知识库所有者'\)/);
});
