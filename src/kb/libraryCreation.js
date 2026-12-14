import { recordSharingChange } from './sharing.js';
import { responsibleId } from './ownership.js';
import { initialAccess } from './permissions.js';
import { validateAccess, LIBRARY_TYPES } from './access.js';
import { assertLibraryCategoryIds, libraryTagScope, materializeLibraryTagIds } from './libraryCategories.js';
export function createLibrary(state,{name,description='',access,initializer='personal',icon,cover,categoryIds,aiVectorized=true},userId){
  if(!LIBRARY_TYPES[initializer])throw Error('请选择知识库类型');
  const title=name.trim();if(!title||title.length>40)throw Error('请输入 1–40 个字符的知识库名称');
  if(description.length>300)throw Error('简介不能超过 300 个字符');
  if(state.spaces.some(s=>!s.deletedAt&&responsibleId(s)===userId&&s.name.trim().toLocaleLowerCase()===title.toLocaleLowerCase()))throw Error('你已有同名知识库，请换一个名称');
  const checked=validateAccess(state,access||initialAccess(state,initializer),[userId]);
  if(initializer==='personal'&&checked.subjects.length)throw Error('个人知识库不能添加其他授权对象');
  const scope=libraryTagScope(initializer);
  const tagUserId=scope==='personal'?userId:userId;
  const materialized=materializeLibraryTagIds(state,scope,tagUserId,categoryIds||[]);
  const categories=assertLibraryCategoryIds(materialized.categoryIds,materialized.state,scope,tagUserId);
  const time=new Date().toISOString(),library={id:crypto.randomUUID(),name:title,kind:initializer,description:description.trim(),ownerId:userId,creatorId:userId,responsibleId:userId,ownership:initializer==='personal'?'personal':'organization',categoryIds:categories,access:checked,aiVectorized:aiVectorized!==false,...(icon?{icon}:{}),...(cover?{cover}:{}),members:[],createdAt:time,updatedAt:time};
  return {library,state:recordSharingChange(materialized.state,{...materialized.state,spaces:[...materialized.state.spaces,library]},library.id,'space',userId)};
}
