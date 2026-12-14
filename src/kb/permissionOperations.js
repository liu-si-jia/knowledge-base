import { recordSharingChange } from './sharing.js';
import { responsibleId } from './ownership.js';
import { accessFingerprint, effectiveAccess, spaceAccess, saveEntityAccess, validateAccess, contentRights, libraryRights, permissionLayers, displayedResponsibles, libraryLocalAccess, libraryType, permissionModeFor } from './access.js';
import { accessFromSubjects, toSubjectAccess, subjectKey } from './permissions.js';
import { prepareAddedCollaborators, rejectNonElevatingInherited } from './collaboratorRules.js';
import { assertLibraryCategoryIds, libraryCategoryIds, libraryTagScope, materializeLibraryTagIds } from './libraryCategories.js';

export function permissionTarget(state,id,entity,userId){
  const item=state[entity==='space'?'spaces':'nodes'].find(n=>n.id===id),rights=entity==='space'?libraryRights(state,item,userId):contentRights(state,item,userId);
  if(!item||item.deletedAt||!rights.manage)throw Error('当前没有管理权限');
  if(entity==='node'&&item.creationDraft)throw Error('请先首次保存新建草稿，再配置权限');
  const library=entity==='space'?item:state.spaces.find(s=>s.id===item.spaceId),owners=displayedResponsibles(state,item,entity).map(row=>row.id);
  const access=entity==='space'?libraryLocalAccess(state,item):item.localAccess||accessFromSubjects(state,[]);
  return {item,library,owners,access:toSubjectAccess(state,access,owners),...(entity==='node'?{layers:permissionLayers(state,item)}:{})};
}
export function addCollaborators(state,{id,entity='node',subjects,expected},userId){
  const target=permissionTarget(state,id,entity,userId);
  if(expected&&accessFingerprint(state,target.item,entity)!==expected)throw Error('当前权限已变化，请关闭后重新打开核对');
  if(libraryType(target.library)==='personal')throw Error('个人内容不能直接添加协作者，请先移动到共享知识库或知识广场');
  if(entity==='node'&&permissionModeFor(target.item)==='inherit')throw Error('当前为继承模式，请先转为自定义后再添加协作者');
  const additions=validateAccess(state,accessFromSubjects(state,prepareAddedCollaborators(subjects,userId)),target.owners).subjects;
  if(!additions.length)throw Error('请至少添加一个新的协作者');
  const direct=entity==='node'?target.layers.local:target.access;
  const inherited=entity==='node'?target.layers.inherited.subjects:[];
  const existing=new Set(direct.subjects.map(subjectKey));
  if(additions.some(s=>existing.has(subjectKey(s))))throw Error('部分对象已有直接授权，请在权限管理中修改');
  const elevated=rejectNonElevatingInherited(additions,inherited);
  if(!elevated.length)throw Error('部分对象已有继承授权，请在权限管理中上调');
  if(elevated.length!==additions.length)throw Error('部分对象已有继承授权，请在权限管理中上调');
  const combined=accessFromSubjects(state,[...direct.subjects,...elevated]);
  return recordSharingChange(state,saveEntityAccess(state,{id,entity,access:combined,...(entity==='node'?{localAccess:combined,permissionMode:'custom'}:{}),expected},userId),id,entity,userId);
}
export function savePermissionDetails(state,{id,entity='node',access,inherit,expected,name,description,expectedMetadata,localAccess,permissionMode,convertedBy,icon,cover,expectedAppearance,categoryIds,expectedCategories,aiVectorized},userId){
  const target=permissionTarget(state,id,entity,userId);
  if(entity==='space'&&name!==undefined){
    if(expectedMetadata&&JSON.stringify([target.item.name,target.item.description||''])!==expectedMetadata)throw Error('知识库信息已在其他页面变化，请重新打开');
    if(expectedAppearance&&JSON.stringify([target.item.icon||null,target.item.cover||null])!==expectedAppearance)throw Error('知识库图标或封面已在其他页面变化，请重新打开');
    const title=name.trim();if(!title||title.length>40)throw Error('请输入 1–40 个字符的知识库名称');if(description.length>300)throw Error('简介不能超过 300 个字符');
    if(state.spaces.some(s=>s.id!==id&&!s.deletedAt&&responsibleId(s)===responsibleId(target.item)&&s.name.trim().toLocaleLowerCase()===title.toLocaleLowerCase()))throw Error('已有同名知识库，请换一个名称');
    const scope=libraryTagScope(target.item);
    const tagUserId=scope==='personal'?responsibleId(target.item):userId;
    let working=state;
    let nextCategories=libraryCategoryIds(target.item,state);
    if(categoryIds!==undefined){
      const materialized=materializeLibraryTagIds(state,scope,tagUserId,categoryIds);
      working=materialized.state;
      nextCategories=assertLibraryCategoryIds(materialized.categoryIds,working,scope,tagUserId);
    }
    if(expectedCategories!==undefined&&JSON.stringify(libraryCategoryIds(target.item,state))!==expectedCategories)throw Error('知识库标签已在其他页面变化，请重新打开');
    const next=saveEntityAccess(working,{id,entity,access,inherit,expected},userId);
    return recordSharingChange(next,{...next,libraryTags:working.libraryTags,spaces:next.spaces.map(s=>s.id===id?{...s,name:title,description:description.trim(),categoryIds:nextCategories,aiVectorized:aiVectorized!==false,...(icon?{icon}:{}),...(cover?{cover}:{})}:s)},id,entity,userId);
  }
  return recordSharingChange(state,saveEntityAccess(state,{id,entity,access,inherit,expected,localAccess,permissionMode,convertedBy},userId),id,entity,userId);
}
