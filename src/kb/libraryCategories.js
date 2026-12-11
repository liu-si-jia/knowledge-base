import { librariesForView } from './access.js';
import { responsibleId } from './ownership.js';
import { didShareLibrary } from './sharing.js';

// Legacy fixed-category ids from the old org-wide catalog. Mapped into scoped tag pools on normalize.
export const LEGACY_LIBRARY_CATEGORY_NAMES = {
  policy: '制度规范',
  project: '项目资料',
  training: '培训学习',
};

export const LEGACY_LIBRARY_CATEGORY_IDS = Object.keys(LEGACY_LIBRARY_CATEGORY_NAMES);

// Stable seed tags. Shared and plaza keep separate ids even when names collide.
export const SEED_LIBRARY_TAGS = {
  personal: {
    'chen-ke': [{ id: 'ltag-chen-training', name: '培训学习', createdBy: 'chen-ke' }],
  },
  shared: [
    { id: 'ltag-shared-policy', name: '制度规范', createdBy: 'zhou-ning' },
    { id: 'ltag-shared-project', name: '项目资料', createdBy: 'zhou-ning' },
  ],
  plaza: [
    { id: 'ltag-plaza-policy', name: '制度规范', createdBy: 'zhao-heng' },
    { id: 'ltag-plaza-training', name: '培训学习', createdBy: 'zhao-heng' },
  ],
};

// Sample library → tag arrangement (replaces the old 4.4 fixed-category table).
export const SEED_LIBRARY_CATEGORY_IDS = {
  'space-personal': [],
  'space-chen-personal': ['ltag-chen-training'],
  'space-handbook': ['ltag-shared-policy'],
  'space-retro': ['ltag-shared-project'],
  'space-company-share': ['ltag-shared-policy', 'ltag-shared-project'],
  'space-plaza': ['ltag-plaza-policy', 'ltag-plaza-training'],
};

const SCOPES = new Set(['personal', 'shared', 'plaza']);
const pendingPrefix = 'pending:';

function normalizeName(name) {
  return String(name || '').trim().replace(/\s+/g, ' ');
}

function cloneTag(tag) {
  return { id: tag.id, name: tag.name, createdBy: tag.createdBy || '', ...(tag.createdAt ? { createdAt: tag.createdAt } : {}) };
}

function emptyLibraryTags() {
  return { personal: {}, shared: [], plaza: [] };
}

export function isPendingLibraryTagId(id) {
  return typeof id === 'string' && id.startsWith(pendingPrefix);
}

export function pendingLibraryTagId(name) {
  return `${pendingPrefix}${normalizeName(name)}`;
}

export function pendingLibraryTagName(id) {
  return isPendingLibraryTagId(id) ? id.slice(pendingPrefix.length) : '';
}

export function libraryTagScope(spaceOrKind) {
  const kind = typeof spaceOrKind === 'string' ? spaceOrKind : spaceOrKind?.kind;
  return SCOPES.has(kind) ? kind : 'shared';
}

function personalOwnerKey(space, userId) {
  return responsibleId(space) || space?.ownerId || userId || '';
}

export function listLibraryTags(state, scope, userId = '') {
  const tags = state?.libraryTags || emptyLibraryTags();
  if (scope === 'personal') {
    const key = userId || state?.viewAs || state?.meId || '';
    return Array.isArray(tags.personal?.[key]) ? tags.personal[key].map(cloneTag) : [];
  }
  if (scope === 'plaza') return Array.isArray(tags.plaza) ? tags.plaza.map(cloneTag) : [];
  return Array.isArray(tags.shared) ? tags.shared.map(cloneTag) : [];
}

export function libraryTagById(state, scope, userId, id) {
  if (isPendingLibraryTagId(id)) return { id, name: pendingLibraryTagName(id), createdBy: userId || '' };
  return listLibraryTags(state, scope, userId).find(tag => tag.id === id) || null;
}

function orderedIds(ids, pool) {
  const picked = new Set(ids);
  const ordered = [];
  for (const tag of pool) {
    if (picked.has(tag.id)) ordered.push(tag.id);
  }
  for (const id of ids) {
    if (isPendingLibraryTagId(id) && !ordered.includes(id)) ordered.push(id);
  }
  return ordered;
}

function dedupeNames(tags) {
  const seen = new Set();
  const out = [];
  for (const tag of tags) {
    const name = normalizeName(tag.name);
    const key = name.toLocaleLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push({ ...cloneTag(tag), name });
  }
  return out;
}

function writePool(state, scope, userId, tags) {
  const current = normalizeLibraryTags(state?.libraryTags);
  if (scope === 'personal') {
    const key = userId || '';
    return {
      ...state,
      libraryTags: {
        ...current,
        personal: { ...current.personal, [key]: dedupeNames(tags) },
      },
    };
  }
  if (scope === 'plaza') {
    return { ...state, libraryTags: { ...current, plaza: dedupeNames(tags) } };
  }
  return { ...state, libraryTags: { ...current, shared: dedupeNames(tags) } };
}

export function normalizeLibraryTags(raw) {
  const base = emptyLibraryTags();
  if (!raw || typeof raw !== 'object') return base;
  const personal = {};
  const sourcePersonal = raw.personal && typeof raw.personal === 'object' && !Array.isArray(raw.personal) ? raw.personal : {};
  for (const [userId, tags] of Object.entries(sourcePersonal)) {
    if (!userId || !Array.isArray(tags)) continue;
    personal[userId] = dedupeNames(tags.filter(tag => tag && typeof tag.id === 'string' && typeof tag.name === 'string'));
  }
  return {
    personal,
    shared: dedupeNames(Array.isArray(raw.shared) ? raw.shared.filter(tag => tag && typeof tag.id === 'string' && typeof tag.name === 'string') : []),
    plaza: dedupeNames(Array.isArray(raw.plaza) ? raw.plaza.filter(tag => tag && typeof tag.id === 'string' && typeof tag.name === 'string') : []),
  };
}

function seedLibraryTags() {
  return normalizeLibraryTags({
    personal: Object.fromEntries(Object.entries(SEED_LIBRARY_TAGS.personal).map(([userId, tags]) => [userId, tags.map(cloneTag)])),
    shared: SEED_LIBRARY_TAGS.shared.map(cloneTag),
    plaza: SEED_LIBRARY_TAGS.plaza.map(cloneTag),
  });
}

function ensureTagInPool(state, scope, userId, name, preferredId) {
  const cleaned = normalizeName(name);
  if (!cleaned) throw Error('请输入标签名称');
  if (cleaned.length > 20) throw Error('标签名称不能超过 20 个字符');
  const pool = listLibraryTags(state, scope, userId);
  const existing = pool.find(tag => tag.name.toLocaleLowerCase() === cleaned.toLocaleLowerCase());
  if (existing) return { state, tag: existing };
  const tag = {
    id: preferredId || `ltag-${scope}-${typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`}`,
    name: cleaned,
    createdBy: userId || '',
    createdAt: new Date().toISOString(),
  };
  return { state: writePool(state, scope, userId, [...pool, tag]), tag };
}

export function ensureLibraryTag(state, { scope, userId, name, id }) {
  if (!SCOPES.has(scope)) throw Error('标签范围无效');
  if (scope === 'personal' && !userId) throw Error('个人标签需要当前用户');
  return ensureTagInPool(state, scope, userId, name, id);
}

export function materializeLibraryTagIds(state, scope, userId, ids = [], { strict = true } = {}) {
  let next = state;
  const resolved = [];
  for (const id of Array.isArray(ids) ? ids : []) {
    if (typeof id !== 'string' || !id) continue;
    if (isPendingLibraryTagId(id)) {
      const result = ensureLibraryTag(next, { scope, userId, name: pendingLibraryTagName(id) });
      next = result.state;
      if (!resolved.includes(result.tag.id)) resolved.push(result.tag.id);
      continue;
    }
    if (!resolved.includes(id)) resolved.push(id);
  }
  const pool = listLibraryTags(next, scope, userId);
  const allowed = new Set(pool.map(tag => tag.id));
  const unknown = resolved.filter(id => !allowed.has(id));
  if (strict && unknown.length) throw Error('标签不在当前范围可选名单中');
  const kept = strict ? resolved : resolved.filter(id => allowed.has(id));
  return { state: next, categoryIds: orderedIds(kept, pool) };
}

export function assertLibraryCategoryIds(value, state, scope, userId) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.some(id => typeof id !== 'string')) throw Error('标签格式不正确');
  const pending = value.filter(isPendingLibraryTagId);
  if (pending.length) throw Error('请先保存新建标签');
  if (!state) {
    // Narrow helper for call sites that only need empty/null handling before state is wired.
    if (value.some(id => !id)) throw Error('标签不在当前范围可选名单中');
    return [...new Set(value)];
  }
  const allowed = new Set(listLibraryTags(state, scope, userId).map(tag => tag.id));
  if (value.some(id => !allowed.has(id))) throw Error('标签不在当前范围可选名单中');
  return orderedIds(value, listLibraryTags(state, scope, userId));
}

function seedIdsForSpace(space) {
  if (space?.id && Object.prototype.hasOwnProperty.call(SEED_LIBRARY_CATEGORY_IDS, space.id)) {
    return [...SEED_LIBRARY_CATEGORY_IDS[space.id]];
  }
  return null;
}

function migrateLegacyIds(state, space, ids) {
  let next = state;
  const scope = libraryTagScope(space);
  const owner = personalOwnerKey(space, state?.viewAs || state?.meId);
  const userId = scope === 'personal' ? owner : (state?.viewAs || state?.meId || space?.ownerId || '');
  const mapped = [];
  for (const id of ids) {
    if (LEGACY_LIBRARY_CATEGORY_NAMES[id]) {
      const result = ensureLibraryTag(next, {
        scope,
        userId: scope === 'personal' ? owner : userId,
        name: LEGACY_LIBRARY_CATEGORY_NAMES[id],
        id: scope === 'personal'
          ? `ltag-${owner || 'user'}-${id}`
          : `ltag-${scope}-${id}`,
      });
      next = result.state;
      mapped.push(result.tag.id);
      continue;
    }
    mapped.push(id);
  }
  return { state: next, ids: mapped, scope, userId: scope === 'personal' ? owner : userId };
}

export function libraryCategoryIds(space, state) {
  const seed = seedIdsForSpace(space);
  if (Array.isArray(space?.categoryIds)) {
    if (!state) return [...new Set(space.categoryIds.filter(id => typeof id === 'string'))];
    const scope = libraryTagScope(space);
    const userId = scope === 'personal' ? personalOwnerKey(space, state.viewAs || state.meId) : (state.viewAs || state.meId || '');
    const allowed = new Set(listLibraryTags(state, scope, userId).map(tag => tag.id));
    return orderedIds(space.categoryIds.filter(id => allowed.has(id)), listLibraryTags(state, scope, userId));
  }
  if (seed) return seed;
  return [];
}

export function libraryCategoryNames(space, state) {
  if (!state) {
    const ids = Array.isArray(space?.categoryIds) ? space.categoryIds : (seedIdsForSpace(space) || []);
    return ids.map(id => LEGACY_LIBRARY_CATEGORY_NAMES[id] || id).filter(Boolean);
  }
  const scope = libraryTagScope(space);
  const userId = scope === 'personal' ? personalOwnerKey(space, state.viewAs || state.meId) : (state.viewAs || state.meId || '');
  const ids = libraryCategoryIds(space, state);
  return ids.map(id => libraryTagById(state, scope, userId, id)?.name).filter(Boolean);
}

export function libraryTagFilters(state, scope, userId) {
  const tags = listLibraryTags(state, scope, userId);
  return [
    { id: 'all', name: '全部标签' },
    ...tags.map(tag => ({ id: tag.id, name: tag.name })),
    { id: 'uncategorized', name: '未分类' },
  ];
}

// Back-compat alias used by older imports; filters are dynamic now.
export const LIBRARY_CATEGORY_FILTERS = [
  { id: 'all', name: '全部标签' },
  { id: 'uncategorized', name: '未分类' },
];

// Back-compat empty catalog; UI should use listLibraryTags.
export const LIBRARY_CATEGORIES = [];

export function libraryMatchesCategory(space, filter = 'all', state) {
  if (!filter || filter === 'all') return true;
  const ids = libraryCategoryIds(space, state);
  if (filter === 'uncategorized') return ids.length === 0;
  return ids.includes(filter);
}

export function filterLibrariesByCategory(libraries, filter = 'all', state) {
  return libraries.filter(space => libraryMatchesCategory(space, filter, state));
}

export function librariesInList(state, userId, section, scope = 'all', category = 'all') {
  const inScope = librariesForView(state, userId, section).filter(space => {
    if (section !== 'shared' || scope === 'all') return true;
    if (scope === 'created') return didShareLibrary(state, space, userId);
    if (scope === 'joined') return responsibleId(space) !== userId;
    return true;
  });
  return filterLibrariesByCategory(inScope, category, state);
}

export function migrateLibraryTagState(state) {
  let next = {
    ...state,
    libraryTags: normalizeLibraryTags(state?.libraryTags),
  };

  // If pools are empty, seed defaults so demo data keeps its labels.
  const seeded = seedLibraryTags();
  const hasAny = Object.values(next.libraryTags.personal).some(list => list.length)
    || next.libraryTags.shared.length
    || next.libraryTags.plaza.length;
  if (!hasAny) next = { ...next, libraryTags: seeded };
  else {
    // Merge missing seed tags by id without renaming user-created ones.
    const merge = (pool, extras) => {
      const ids = new Set(pool.map(tag => tag.id));
      const names = new Set(pool.map(tag => tag.name.toLocaleLowerCase()));
      const out = [...pool];
      for (const tag of extras) {
        if (ids.has(tag.id) || names.has(tag.name.toLocaleLowerCase())) continue;
        out.push(cloneTag(tag));
      }
      return out;
    };
    const personal = { ...next.libraryTags.personal };
    for (const [userId, tags] of Object.entries(seeded.personal)) {
      personal[userId] = merge(personal[userId] || [], tags);
    }
    next = {
      ...next,
      libraryTags: {
        personal,
        shared: merge(next.libraryTags.shared, seeded.shared),
        plaza: merge(next.libraryTags.plaza, seeded.plaza),
      },
    };
  }

  const spaces = [];
  for (const space of Array.isArray(next.spaces) ? next.spaces : []) {
    if (!space) continue;
    const rawIds = Array.isArray(space.categoryIds)
      ? space.categoryIds
      : (seedIdsForSpace(space) || []);
    const migrated = migrateLegacyIds(next, space, rawIds);
    next = migrated.state;
    const materialized = materializeLibraryTagIds(next, migrated.scope, migrated.userId, migrated.ids, { strict: false });
    next = materialized.state;
    // Drop unknown / illegal leftovers after materialize (materialize already filters).
    spaces.push({ ...space, categoryIds: materialized.categoryIds });
  }
  return { ...next, spaces };
}

export function libraryTagFieldHint(scope) {
  if (scope === 'personal') return '个人标签仅自己可见可用，可多选，也可新建。';
  if (scope === 'plaza') return '广场标签为共用池，与共享知识库互不互通；可选用他人已建标签，也可新建。';
  return '共享标签为共用池，可选用他人已建标签，也可新建。';
}
