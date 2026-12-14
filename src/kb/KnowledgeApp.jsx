import KnowledgeNotice from './KnowledgeNotice.jsx';
import { resultLocation } from './resultLocation.js';
import { commitCreationDraft, abandonCreationDraft } from './creationDrafts.js';
import { selectionSummary } from './treeSelection.js';
import './recycle.css';
import HandoverDialog from './HandoverDialog.jsx';
import { handoverReason } from './handover.js';
import { creatorId, responsibleId } from './ownership.js';
import { queueReleasedResources, flushResourceCleanup } from './resourceCleanup.js';
import { stageUploadBatch, visibleUploadTasks } from './uploadTasks.js';
import GlobalSearch from './GlobalSearch.jsx';
import { readDocumentDraft, storeDocumentDraft, removeDocumentDraft } from './documentDrafts.js';
import { uploadPath, validateUploadSelection } from './folderUploads.js';
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Archive, ArrowClockwise, ArrowCounterClockwise, ArrowUp, ArrowsDownUp, ArrowsOutSimple,
  BookBookmark, Books, Briefcase, CaretDown, CaretRight, ChartBar, ChatCircleDots,
  CheckSquare, Clock, Compass, Copy, CornersOut, DotsThree, Eraser, Eye, File, FileText,
  FolderOpen, Globe, House, Lightbulb, LinkSimple, List, ListNumbers, MagnifyingGlass,
  Microphone, Note, PaintRoller, PencilLine, PencilSimple, Plus, ProjectorScreenChart,
  PushPin, Robot, SidebarSimple, Sparkle, TextAlignLeft, TextIndent,
  TextOutdent, Trash, UploadSimple, UserCircle, UsersThree, Warning, X,
} from "@phosphor-icons/react";
import { publicAsset } from "../publicAsset.js";
import AccessDialog, { LibraryCreateDialog } from "./AccessDialog.jsx";
import FileMenu from './FileMenu.jsx';
import PinnedLibraries from './PinnedLibraries.jsx';
import HomeDisplaySettings from './HomeDisplaySettings.jsx';
import { homeColumns } from './homeDisplay.js';
import { homeEntries, recentVisits, visitContent, toggleNodePin, isContentPinned } from './personalization.js';
import AskPage from './AskPage.jsx';
import { applyDocumentAiDockClearance, latestDocumentAiRevealTarget, scrollDocumentAiToLatestTurn } from './documentAiScroll.js';
import { openStoredContent } from './documentOpen.js';
import { ASK_DISCLAIMER, mockAnswer, rewriteSuggestion } from './askAiAnswers.js';
import { CAPSULE_READY_MS, DOC_PLACEHOLDER, STEP2_HIT, UNAUTHORIZED_EDIT, capsulesForDocument, documentDrawerAnswer, drawerReplyPhase, insertAfterSelectedText, prefersReducedMotion, replaceSelectedText, writingCardAnswer, writingCardPhase } from './documentAskAi.js';
import DocumentAskReply from './DocumentAskReply.jsx';
import DocumentSelectionLayer from './DocumentSelectionLayer.jsx';
import './documentAskAi.css';
import './refinements.css';
import { useLocationDialog } from './LocationPicker.jsx';
import { actionReason, favorites, setFavorite, batchPreflight, performBatch, sourceLocations } from './fileActions.js';
import { RenameDialog, FileInformation, DownloadDialog, PrintDialog, ConfirmAction } from './ActionDialogs.jsx';
import BatchRelocateDialog from './BatchRelocateDialog.jsx';
import RestoreLocationDialog from './RestoreLocationDialog.jsx';
import { deleteLibrary, restoreLibrary, permanentlyDeleteLibrary, libraryDeletionSnapshot } from './libraryLifecycle.js';
import { libraryDeleteBody, contentDeleteBody, LIBRARY_PERMANENT_DELETE_COPY, contentPermanentDeleteBody } from './deleteCopy.js';
import { matchesRecycleQuery, recycleLibraryHaystack, recycleLibraryLocation, recycleNodeHaystack, recycleNodeLocation } from './recycleSearch.js';
import { VIEW_LABELS, activeNode, actualNodes, contentRights, libraryRights, librariesForView, libraryStats, projectedEntries, spaceAccess, validView, safeFolderTrail, deleteContent, restoreContent, contentTree, libraryType, LIBRARY_TYPES, restoreNeedsLocation } from "./access.js";
import CreationDialog, { CreateMenu, ContentIcon, launchDocument } from "./CreationFlow.jsx";
import { UploadDialog, UploadQueue, UploadMenu } from "./UploadFlow.jsx";
import UploadedFilePreview from "./UploadedFilePreview.jsx";
import DocumentTitle from "./DocumentTitle.jsx";
import SimpleContentEditor from "./SimpleContentEditor.jsx";
import { useDocumentPanel, documentOutline, documentSections, scrollDocumentSection } from './documentInteractions.js';
import { knowledgePool } from './DocumentAIControls.jsx';
import './documentInteractions.css';
import { LibraryPage, SpaceDetail } from "./LibraryViews.jsx";
import RelocateDialog from "./RelocateDialog.jsx";
import { relocationSource } from "./contentOperations.js";
import { contentView } from "./access.js";
import { contentLabel, contentText, folderTrail, parseContent, writableLibraries, validateDestination } from "./contentCreation.js";
import {
  can, loadState, memberName, nodeRole, normalizeState, seedState, roleLabel, saveState,
  spaceRole, teamRole, visibleNodes, visibleSpaces, STORAGE_KEY,
} from "./store.js";

const spaceUrl = (id, view, folder = "") => `/space/${id}?view=${view}${folder ? `&folder=${folder}` : ""}`;
const CARD_TONES = ["", "ice", "night", "amber"];
const CARD_ICONS = [FolderOpen, Briefcase, Lightbulb, Archive];

function useStore() {
  const [state, setState] = useState(loadState);
  useEffect(() => {
    const sync = event => { if (!event || event.type==='focus' || event.key === STORAGE_KEY) setState(loadState()); };
    sync();flushResourceCleanup(loadState).catch(()=>{});
    window.addEventListener("storage", sync);
    window.addEventListener("focus", sync);
    return () => { window.removeEventListener("storage", sync); window.removeEventListener("focus", sync); };
  }, []);
  const update = recipe => {
    const previous=loadState();let next;
    try{next=saveState(recipe(previous),{expectedRevision:previous.writeRevision||''});}
    catch(error){if(error.code==='STALE_WRITE'){setState(loadState());window.dispatchEvent(new CustomEvent('kb-write-conflict',{detail:error.message}));}throw error;}
    setState(next);
    try{queueReleasedResources(previous,next);}catch{}
    flushResourceCleanup(loadState).catch(()=>{});
    return next;
  };
  return [state, update];
}

function route() {
  const [pathname, search = ""] = (window.location.hash.replace(/^#/, "") || "/home").split("?");
  const parts = pathname.split("/").filter(Boolean), params = new URLSearchParams(search);
  return { path: parts[0] || "home", id: parts[1] || "", editing: params.get("edit") === "1", folder: params.get("folder") || "", view: params.get("view") || "", locate: params.get('locate') || '' };
}

function go(path) {
  window.location.hash = path.startsWith("/") ? path : `/${path}`;
}

function formatTime(value) {
  if (!value) return "刚刚";
  const date = new Date(value);
  const now = new Date();
  const hm = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  if (date.toDateString() === now.toDateString()) return `今天 ${hm}`;
  return `${date.getMonth() + 1}月${date.getDate()}日 ${hm}`;
}

const answerAllowed = (state, userId, answer) => answer.citations.every(c => can(nodeRole(state, state.nodes.find(n => n.id === c.id), userId), "view"));

function assistantNote(answer) {
  const names = (answer?.citations || []).map((cite) => cite.name).filter(Boolean);
  if (names.length) return `已引用 ${names.join('、')}`;
  return answer?.note || '';
}

export function KnowledgeApp() {
  const [state, update] = useStore();
  const [location, setLocation] = useState(route);
  const navigationGuard=useRef(null);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeAction,setNoticeAction]=useState(null),[noticePaused,setNoticePaused]=useState(false);
  const [confirm, setConfirm] = useState(null);
  const [subnavCollapsed, setSubnavCollapsed] = useState(false);
  const [subnavWidth, setSubnavWidth] = useState(228);
  const [detailAiOpen, setDetailAiOpen] = useState(false);
  const [detailAiTarget,setDetailAiTarget]=useState(null),detailAiReturnFocus=useRef(null);
  const [createContext, setCreateContext] = useState(null);
  const [folderDraft, setFolderDraft] = useState(null);
  const [uploadContext, setUploadContext] = useState(null);
  const uploadJobs=visibleUploadTasks(state,state.viewAs);
  const uploadInput=useRef(null),folderUploadInput=useRef(null),pendingUpload=useRef(null);
  const [relocateContext, setRelocateContext] = useState(null);
  const [libraryDialog, setLibraryDialog] = useState(false);
  const [accessTarget, setAccessTarget] = useState(null);
  const [handoverTarget,setHandoverTarget]=useState(null);
  const [actionContext, setActionContext] = useState(null);
  const [menuFor, setMenuFor] = useState("");
  useEffect(()=>{if(!notice||noticePaused)return;const timer=setTimeout(()=>{setNotice('');setNoticeAction(null);},noticeAction?12000:5000);return()=>clearTimeout(timer);},[notice,noticeAction,noticePaused]);

  useEffect(() => {
    const sync = event => {
      if(navigationGuard.current&&!navigationGuard.current(window.location.hash)){
        window.history.replaceState(null,'',event.oldURL);return;
      }
      setLocation(route());
    };
    window.addEventListener("hashchange", sync);
    if (!window.location.hash) go("/home");
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  useEffect(() => { if(location.path==='admin'){go('/home');return;} setDetailAiOpen(false);setDetailAiTarget(null); setMenuFor(""); setCreateContext(null); setLibraryDialog(false);setRelocateContext(null); setAccessTarget(null);setHandoverTarget(null);setActionContext(null); setConfirm(null); setUploadContext(null);pendingUpload.current=null;setFolderDraft(current=>current&&location.path==='space'&&current.spaceId===location.id&&current.parentId===(location.folder||'')&&current.userId===state.viewAs?current:null); }, [location.path, location.id, location.folder, location.view, state.viewAs]);

  const userId = state.viewAs;
  const spaces = visibleSpaces(state, userId);
  const say=(text,target=null)=>{setNotice(text);setNoticeAction(target?{...target,userId}:null);setNoticePaused(false);};
  const closeNotice=()=>{setNotice('');setNoticeAction(null);setNoticePaused(false);};
  useEffect(()=>{
    const showConflict=event=>{setNotice(event.detail);setNoticeAction(null);setNoticePaused(false);};
    window.addEventListener('kb-write-conflict',showConflict);
    return()=>window.removeEventListener('kb-write-conflict',showConflict);
  },[]);
  const viewNotice=()=>{try{const destination=resultLocation(loadState(),noticeAction,userId);setNoticePaused(false);go(destination);}catch(error){say(error.message);}};
  useEffect(()=>{setNotice('');setNoticeAction(null);setNoticePaused(false);},[userId]);
  const openDoc = id => {
    try{update(current=>visitContent(current,id,userId));}catch(error){say(error.message);return;}
    openStoredContent(loadState(), id, userId, {
      go,
      onBlocked: () => say('浏览器拦截了新标签，请允许弹出窗口后重试'),
    });
  };
  const openAccess = (item, entity = "node") => setAccessTarget({ id: item.id, entity });
  const openHandover=(item,entity='node')=>{const reason=handoverReason(loadState(),item.id,entity,userId);if(reason){say(reason);return;}setHandoverTarget({id:item.id,entity});};
  const openSettings = item => setAccessTarget({id:item.id,entity:'space',mode:'settings'});
  const section = location.path === "plaza" ? "plaza" : location.path === "personal" ? "personal" : location.path === "shared" ? "shared" : "";
  const isLibrary = ["plaza", "shared", "personal"].includes(location.path);
  const isDetail = location.path === "space";
  const space = state.spaces.find((item) => item.id === location.id);
  const folderPath=safeFolderTrail(state,space?.id,userId,libraryType(space),location.folder);
  useEffect(()=>{
    if(!detailAiTarget)return;
    const target=state.nodes.find(node=>node.id===detailAiTarget.id);
    if(!activeNode(state,target)||!contentRights(state,target,userId).view||(isDetail&&target.spaceId!==space?.id)){
      setDetailAiOpen(false);setDetailAiTarget(null);
    }
  },[state,userId,detailAiTarget,isDetail,space?.id]);
  useEffect(()=>{
    const current=location.path==='doc'?state.nodes.find(n=>n.id===location.id):null,library=location.path==='space'?state.spaces.find(s=>s.id===location.id):state.spaces.find(s=>s.id===current?.spaceId);
    if(!library||!['space','doc'].includes(location.path))return;
    const kind=libraryType(library),folder=location.path==='doc'?current?.parentId||'':safeFolderTrail(state,library.id,userId,kind,location.folder).at(-1)||'';
    if(location.view!==kind||location.folder!==folder)go(location.path==='space'?spaceUrl(library.id,kind,folder):`/doc/${current.id}?view=${kind}${folder?`&folder=${folder}`:''}${location.editing?'&edit=1':''}`);
  },[state,location.path,location.id,location.view,location.folder]);


  const startSubnavResize = (event) => {
    if (subnavCollapsed) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = subnavWidth;
    const move = (moveEvent) => setSubnavWidth(Math.min(360, Math.max(190, startWidth + moveEvent.clientX - startX)));
    const stop = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", stop); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop, { once: true });
  };

  const beginFolder = position => {
    const view=contentView(state,{spaceId:position.spaceId,parentId:position.parentId||'',inherit:true,ownerId:userId},userId,position.view);
    setQuery('');setFolderDraft({...position,parentId:position.parentId||'',view,userId,token:crypto.randomUUID()});go(spaceUrl(position.spaceId,view,position.parentId));
  };
  const startCreate = (format, options = {}) => {
    const context={ format, view: location.path === "space" ? validView(state, space, userId, location.view) : section, ...options, ...(location.path === "home"&&!options.lockedSpaceId ? { spaceId: "", parentId: "", lockedSpaceId: "", category: "", view: "" } : {}) };
    if(location.path!=='space'&&!options.lockedSpaceId){setCreateContext(context);return;}
    try{validateDestination(loadState(),context,userId);if(format==='folder')beginFolder(context);else{const result=launchDocument(update,context,userId);created(result.node,{view:context.view});if(!result.opened)setCreateContext({...context,recoveryNode:result.node});}}catch(error){say(error.message);}
  };
  const enqueueUploads = async (position,files) => {
    try{await stageUploadBatch(update,position,files,userId);}catch(error){say(error.message);throw error;}
  };
  const startUpload = (options={}) => {
    if(location.path!=='space'&&!options.spaceId){setUploadContext({category:section,kind:options.kind||'file'});return;}
    const targetSpaceId=options.spaceId||space.id;
    const fields={spaceId:targetSpaceId,parentId:options.parentId??folderPath.at(-1)??'',lockedSpaceId:targetSpaceId};
    try{validateDestination(loadState(),fields,userId);pendingUpload.current=fields;const chooser=options.kind==='folder'?folderUploadInput.current:uploadInput.current;chooser.value='';chooser.click();}catch(error){say(error.message);}
  };
  const created = (node, destination = {}) => {
    say(`已创建${contentLabel(node)}「${node.name}」。`);
    if (node.type === "folder") go(spaceUrl(node.spaceId, contentView(state, node, userId, destination.view || createContext?.view), node.parentId));
  };
  const openRelocate = (node, mode, view = "") => {
    try { const current=loadState(),source=relocationSource(current,node.id,mode,userId).node;setRelocateContext({id:source.id,mode,spaceId:source.spaceId,parentId:source.parentId||"",name:source.name,view}); }
    catch (error) { say(error.message); }
  };
  const relocationDialog = relocateContext && <RelocateDialog state={state} userId={userId} context={relocateContext} update={update} onClose={() => setRelocateContext(null)} onSaved={(text,node)=>{const latest=loadState(),view=contentView(latest,node,userId);say(text,{entity:'node',id:node.id});if(location.path==='doc'&&relocateContext.mode==='move')go(`/doc/${node.id}?view=${view}${node.parentId?`&folder=${node.parentId}`:''}`);}} />;
  const uploadQueue=<UploadQueue jobs={uploadJobs} userId={userId} update={update} onOpen={openDoc}/>;
  const fileAction=(action,node,options={})=>{
    try{
      const latest=loadState(),current=latest.nodes.find(n=>n.id===node.id),reason=actionReason(latest,current,userId,action);if(reason)throw Error(reason);
      if(action==='create-in'){if(current.type!=='folder')throw Error('请选择文件夹');startCreate(options.format,{view:libraryType(latest.spaces.find(s=>s.id===current.spaceId)),lockedSpaceId:current.spaceId,spaceId:current.spaceId,parentId:current.id});return;}
      if(action==='upload-in'){if(current.type!=='folder')throw Error('请选择文件夹');startUpload({spaceId:current.spaceId,parentId:current.id,kind:options.kind});return;}
      if(action==='discard-draft'){setConfirm({title:`放弃新建「${current.name}」？`,body:'该草稿尚未首次保存，放弃后将删除草稿及暂存内容。',confirmText:'放弃新建',action:()=>{try{update(value=>{if(value.viewAs!==userId)throw Error('当前用户已变化');return abandonCreationDraft(value,current.id,userId);});removeDocumentDraft(userId,current.id);say('已放弃新建');}catch(error){say(error.message);}}});return;}
      if(action==='open'){openDoc(current.id);return;}
      if(action==='ai'){detailAiReturnFocus.current=document.activeElement;setDetailAiTarget({id:current.id,spaceId:current.spaceId});setDetailAiOpen(true);return;}
      if(action==='favorite'){update(s=>setFavorite(s,current.id,userId));say(favorites(latest,userId).includes(current.id)?'已取消收藏':'已收藏');return;}
      if(action==='pin'){const pinned=isContentPinned(latest,userId,current.id);update(s=>toggleNodePin(s,userId,current.id));say(pinned?'已取消置顶':'已添加到左侧置顶');return;}
      if(action==='permissions'){openAccess(current);return;}
      if(action==='handover'){openHandover(current);return;}
      if(action==='copy'||action==='move'){openRelocate(current,action,location.view);return;}
      if(action==='locate'){const view=contentView(latest,current,userId,location.view);go(`${spaceUrl(current.spaceId,view,current.parentId)}&locate=${current.id}`);return;}
      setActionContext({action,id:current.id,ids:[current.id],spaceId:current.spaceId,expected:sourceLocations(latest,[current.id])});
    }catch(error){say(error.message);}
  };
  const batchAction=(action,ids,spaceId,onSuccess)=>{
    try{const latest=loadState();batchPreflight(latest,{ids,spaceId,action},userId);setActionContext({action,ids:[...ids],spaceId,batch:true,onSuccess,expected:sourceLocations(latest,ids)});}catch(error){say(error.message);}
  };
  const closeAction=()=>setActionContext(null);
  const actionDone=text=>{actionContext?.onSuccess?.();setActionContext(null);say(text);};
  const actionNode=state.nodes.find(n=>n.id===actionContext?.id);
  const requestLibraryDelete=item=>{const latest=loadState(),library=latest.spaces.find(space=>space.id===item.id);if(!library||!libraryRights(latest,library,userId).manage){say('当前没有管理权限');return;}setActionContext({action:'delete-library',id:item.id,name:library.name,kind:libraryType(library),expected:libraryDeletionSnapshot(latest,item.id)});};
  const confirmLibraryDelete=()=>{
    try{
      update(current=>{if(current.viewAs!==userId)throw Error('当前用户已变化，请重新操作');return deleteLibrary(current,actionContext.id,userId,actionContext.expected);});
      setAccessTarget(null);setActionContext(null);say('知识库已移入回收站');
      if(location.path==='space'||location.path==='doc')go(`/${actionContext.kind}`);
    }catch(error){setActionContext(current=>({...current,error:error.message}));}
  };
  const accessDialog=accessTarget&&<AccessDialog state={state} userId={userId} item={(accessTarget.entity==='space'?state.spaces:state.nodes).find(n=>n.id===accessTarget.id)} entity={accessTarget.entity} settings={accessTarget.mode==='settings'} onDelete={requestLibraryDelete} onHandover={openHandover} update={update} onClose={()=>setAccessTarget(null)} onSaved={()=>{say(accessTarget.mode==='settings'?'知识库设置已保存':'权限已保存');if(accessTarget.entity==='space'&&location.path==='space'){const latest=loadState();if(!librariesForView(latest,userId,location.view).some(s=>s.id===location.id)){const next=['personal','shared','plaza'].find(v=>librariesForView(latest,userId,v).some(s=>s.id===location.id));go(next?spaceUrl(location.id,next):'/home');}}}}/>;
  const handoverDialog=handoverTarget&&<HandoverDialog state={state} userId={userId} {...handoverTarget} update={update} onClose={()=>setHandoverTarget(null)} onSaved={result=>{const {id,entity}=handoverTarget;setAccessTarget(null);setHandoverTarget(null);say(`已转交 ${result.changedCount} 项内容的所有者`);const target=result.state[entity==='space'?'spaces':'nodes'].find(row=>row.id===id),rights=entity==='space'?libraryRights(result.state,target,userId):contentRights(result.state,target,userId);if(!rights.view)go('/home');}}/>;
  const actionDialogs=<>{accessDialog}{handoverDialog}
    {actionContext?.action==='delete-library'&&<ConfirmAction title={`删除知识库「${actionContext.name}」？`} body={libraryDeleteBody(actionContext.error)} confirmText="删除" cancelText="取消" danger onClose={closeAction} onConfirm={confirmLibraryDelete}/>}

    {actionContext?.action==='rename'&&actionNode&&<RenameDialog node={actionNode} userId={userId} update={update} onClose={saved=>{closeAction();if(saved)say('名称已保存');}}/>}
    {actionContext?.action==='info'&&actionNode&&<FileInformation state={state} node={actionNode} userId={userId} onClose={closeAction}/>}
    {actionContext?.action==='print'&&actionNode&&<PrintDialog state={state} node={actionNode} userId={userId} onClose={closeAction} onNotice={say}/>}
    {actionContext?.action==='download'&&<DownloadDialog state={state} {...actionContext} userId={userId} onClose={closeAction} onSuccess={()=>actionDone('下载文件已生成')}/>}
    {actionContext?.batch&&['move','copy'].includes(actionContext.action)&&<BatchRelocateDialog state={state} {...actionContext} mode={actionContext.action} view={location.view} userId={userId} update={update} onClose={closeAction} onSuccess={result=>{actionContext.onSuccess?.();say(actionContext.action==='move'?'已移动所选内容':'已创建副本',{entity:'nodes',ids:result.nodes.map(node=>node.id)});}}/>}
    {actionContext?.action==='delete'&&<ConfirmAction title={actionContext.batch?`删除所选 ${actionContext.ids.length} 项内容？`:`删除「${actionNode?.name}」？`} body={contentDeleteBody({batchSummary:actionContext.batch?selectionSummary(state,actionContext.ids):'',hasFolder:actionContext.ids.some(id=>state.nodes.find(n=>n.id===id)?.type==='folder'),error:actionContext.error})} confirmText="删除" cancelText="取消" danger onClose={closeAction} onConfirm={()=>{try{update(s=>performBatch(s,{...actionContext,action:'delete'},userId).state);actionDone('已移入回收站');if(location.path==='doc')go(spaceUrl(actionNode.spaceId,location.view,actionNode.parentId));}catch(e){setActionContext(current=>({...current,error:e.message}));}}}/>}</>;

  if (location.path === "doc") {
    return <><DocumentPage key={`${location.id}:${userId}`} navigationGuard={navigationGuard} state={state} update={update} userId={userId} nodeId={location.id} startEditing={location.editing} origin={location.view} fromFolder={location.folder} say={say} setConfirm={setConfirm} onOpen={openDoc} onAction={fileAction} notice={notice} setNotice={setNotice} noticeAction={noticeAction} onNoticeView={viewNotice} onNoticePause={setNoticePaused} onNoticeClose={closeNotice} />{actionDialogs}{relocationDialog}{uploadQueue}{confirm && <ConfirmDialog {...confirm} onClose={() => setConfirm(null)} />}</>;
  }

  const drawerSpace=detailAiTarget?state.spaces.find(item=>item.id===state.nodes.find(node=>node.id===detailAiTarget.id)?.spaceId):space;
  const drawerVisible=detailAiOpen&&(isDetail||location.path==='home')&&!!drawerSpace;
  const drawerColumn='clamp(280px, 32vw, 420px)';
  const shellColumns = isDetail
    ? (drawerVisible ? `minmax(0,1fr) ${drawerColumn}` : "minmax(0,1fr)")
    : `${subnavCollapsed ? 58 : subnavWidth}px minmax(0,1fr)${drawerVisible?` ${drawerColumn}`:''}`;

  return <div className="knowledge-product">
    <section className={`knowledge-shell${subnavCollapsed ? " subnav-collapsed" : ""}${isDetail ? " detail-view" : ""}${drawerVisible?" has-context-ai-drawer":""}`} style={{ gridTemplateColumns: shellColumns }}>
      {!isDetail && <aside className="knowledge-subnav">
        <div className="knowledge-subnav-title">
          <Books size={21} weight="fill" />
          <strong>知识库</strong>
          <button type="button" className="knowledge-subnav-toggle" aria-label={subnavCollapsed ? "展开侧栏" : "收起侧栏"} onClick={() => setSubnavCollapsed((value) => !value)}><SidebarSimple size={19} /></button>
        </div>
        <GlobalSearch state={state} userId={userId} onOpen={openDoc} onLibrary={(id,view)=>go(spaceUrl(id,view))} onNotice={say}/>
        <nav>
          <button title="问AI" className={location.path === "ask" ? "active" : ""} onClick={() => go("/ask")}><ChatCircleDots size={19} />问AI</button>
          <button title="主页" className={location.path === "home" ? "active" : ""} onClick={() => { setQuery(""); go("/home"); }}><House size={19} />主页</button>
          <button title="知识广场" className={location.path === "plaza" ? "active" : ""} onClick={() => { setQuery(""); go("/plaza"); }}><Compass size={19} />知识广场</button>
          <button title="共享知识库" className={location.path === "shared" ? "active" : ""} onClick={() => { setQuery(""); go("/shared"); }}><UsersThree size={19} />共享知识库</button>
          <button title="个人知识库" className={location.path === "personal" ? "active" : ""} onClick={() => { setQuery(""); go("/personal"); }}><BookBookmark size={19} weight="fill" />个人知识库</button>
          <button title="回收站" className={location.path === "recycle" ? "active" : ""} onClick={() => go("/recycle")}><Trash size={19} />回收站</button>
        </nav>
        <PinnedLibraries state={state} userId={userId} update={update} onOpen={item=>{if(item.kind==='node')openDoc(item.node.id);else go(spaceUrl(item.library.id,item.view));}} onNotice={say}/>
        <div className="kb-identity">
          <small>{state.org.name} · 当前身份</small>
          <select aria-label="当前身份" value={state.viewAs} onChange={(event) => update((current) => ({ ...current, viewAs: event.target.value }))}>
            {state.members.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.title}</option>)}
          </select>
          <div className="kb-footer-actions">
            <a className="kb-product-intro" href={publicAsset('product-introduction.html')} target="_blank" rel="noopener noreferrer"><Books size={15}/>产品介绍</a>
            <button className="kb-reset-example" type="button" onClick={() => setConfirm({ title: "恢复示例数据", body: "这会清掉你在本机保存的演示内容。", action: () => update(() => normalizeState(seedState())) })}>恢复示例</button>
          </div>
        </div>
        {!subnavCollapsed && <div className="knowledge-subnav-resize-handle" role="separator" aria-label="调整侧栏宽度" onPointerDown={startSubnavResize} />}
      </aside>}
      <div className={`knowledge-page${detailAiOpen && isDetail ? " detail-ai-open" : ""}`}>
        {location.path === "home" && <HomePage state={state} userId={userId} query={query} onOpen={openDoc} update={update} startUpload={startUpload} onCreateLibrary={()=>setLibraryDialog(true)} startCreate={startCreate} openRelocate={openRelocate} onAction={fileAction} />}
        {location.path === "ask" && <div className="ask-page-frame"><AskPage state={state} userId={userId} onOpen={openDoc} mockAnswer={mockAnswer} answerAllowed={answerAllowed} update={update} /></div>}
        {isLibrary && <LibraryPage state={state} userId={userId} section={section} startCreate={startCreate} startUpload={startUpload} onCreateLibrary={() => setLibraryDialog(true)} update={update} openSettings={openSettings} say={say} />}
        {isDetail && <SpaceDetail state={state} userId={userId} space={space} query={query} folderPath={folderPath} menuFor={menuFor} setMenuFor={setMenuFor} detailAiOpen={detailAiOpen} setDetailAiOpen={setDetailAiOpen} openSettings={openSettings} openAccess={item=>openAccess(item,'space')} onAction={fileAction} onBatch={batchAction} locateId={location.locate} origin={location.view} startCreate={startCreate} startUpload={startUpload} folderDraft={folderDraft} onCloseFolder={()=>setFolderDraft(null)} onFolderCreated={node=>say(`已创建文件夹「${node.name}」`)} openDoc={openDoc} openRelocate={openRelocate} say={say} setConfirm={setConfirm} update={update} />}
        {location.path === "recycle" && <RecyclePage state={state} userId={userId} update={update} setConfirm={setConfirm} say={say} />}
      </div>
      {(isDetail||location.path==='home')&&drawerSpace&&<SpaceAiDrawer open={drawerVisible} key={`${userId}:${detailAiTarget?.id||drawerSpace.id}`} state={state} userId={userId} space={drawerSpace} targetId={detailAiTarget?.id} onOpen={openDoc} onClose={() => {setDetailAiOpen(false);requestAnimationFrame(()=>{const target=document.querySelector('[aria-controls="knowledge-context-ai-drawer"]')||(detailAiReturnFocus.current?.isConnected?detailAiReturnFocus.current:document.querySelector('.knowledge-home-header input'));if(target?.isConnected)target.focus();});}} />}
    </section>
    <input ref={uploadInput} type="file" multiple hidden aria-label="库内上传文件" onCancel={()=>{pendingUpload.current=null;}} onChange={e=>{if(pendingUpload.current&&e.target.files.length)enqueueUploads(pendingUpload.current,Array.from(e.target.files)).catch(()=>{});pendingUpload.current=null;e.target.value='';}}/>
    {createContext && <CreationDialog state={state} userId={userId} context={createContext} update={update} onClose={() => setCreateContext(null)} onCreated={created} onFolderLocation={beginFolder} />}
    <input ref={folderUploadInput} type="file" webkitdirectory="" directory="" multiple hidden aria-label="库内上传文件夹" onCancel={()=>{pendingUpload.current=null;}} onChange={e=>{if(pendingUpload.current&&e.target.files.length)enqueueUploads(pendingUpload.current,Array.from(e.target.files)).catch(()=>{});pendingUpload.current=null;e.target.value='';}}/>
    {uploadContext&&<UploadDialog state={state} userId={userId} context={uploadContext} onClose={()=>setUploadContext(null)} onStart={async(position,files)=>{await enqueueUploads(position,files);if(section){const view=contentView(state,{spaceId:position.spaceId,parentId:position.parentId,inherit:true},userId,position.view);go(spaceUrl(position.spaceId,view,position.parentId));}setQuery('');}}/>}
    {uploadQueue}
    {relocationDialog}
    {libraryDialog && <LibraryCreateDialog state={state} userId={userId} view={section || "personal"} chooseInitializer={location.path==='home'} update={update} onClose={() => setLibraryDialog(false)} onCreated={lib => { const view = libraryType(lib); setQuery('');go(spaceUrl(lib.id, view)); say(`已创建知识库「${lib.name}」`); }} />}
    {actionDialogs}
    {confirm && <ConfirmDialog {...confirm} onClose={() => setConfirm(null)} />}
    {notice&&<KnowledgeNotice text={notice} onClose={closeNotice} onView={noticeAction?viewNotice:undefined} onPause={setNoticePaused}/>}
  </div>;
}

function Empty({ title, body, action }) {
  return <div className="knowledge-empty"><MagnifyingGlass size={28} /><strong>{title}</strong><span>{body}</span>{action && <div className="new-create-empty">{action}</div>}</div>;
}

function HomePage({ state, userId, query = "", onOpen, update, startUpload, onCreateLibrary, startCreate, openRelocate, onAction }) {
  const [tab, setTab] = useState("recent");
  const list=homeEntries(state,userId,tab);
  const visits=recentVisits(state,userId);
  const columns=homeColumns(state,userId).filter(column=>!column.hidden);
  const grid={gridTemplateColumns:`minmax(260px,2fr) ${columns.map(column=>column.width).join(' ')} 104px`,minWidth:380+18*(columns.length+1)+columns.reduce((sum,column)=>sum+({location:150,owner:110}[column.id]||130),0)};
  const editable = writableLibraries(state, userId)[0];
  return <>
    <header className="knowledge-home-header"><h1>主页</h1></header>
    <div className="knowledge-home-actions kb-shortcut-actions">
      <CreateMenu variant="home" disabled={!editable} reason="没有可编辑的知识库，请先创建知识库或获得编辑权限" onChoose={format => startCreate(format)} />
      <UploadMenu variant="home" disabled={!editable} reason="没有可编辑的位置" onChoose={kind=>startUpload({kind})}/>
      <button type="button" className="kb-shortcut-create-library" onClick={onCreateLibrary}><span className="kb-shortcut-icon" aria-hidden="true"><BookBookmark size={22} weight="fill"/></span><span><strong>新建知识库</strong></span><CaretRight size={16}/></button>
    </div>
    <div className="knowledge-home-toolbar"><div role="tablist" aria-label="文档范围">{[["recent", "最近"], ["favorite", "收藏"], ["shared", "与我共享"], ["mine", "我共享的"]].map(([value, label]) => <button className={tab === value ? "active" : ""} role="tab" aria-selected={tab === value} key={value} onClick={() => setTab(value)}>{label}</button>)}</div><HomeDisplaySettings state={state} userId={userId} update={update}/></div>
    <div className="home-document-scroll"><div className="knowledge-document-table home-document-table">
      <div className="knowledge-document-row home-document-row head" style={grid}><span>标题</span>{columns.map(column=><span key={column.id} data-column={column.id}>{column.label}{column.id==='visitedAt'&&tab==='recent'?' ↓':''}</span>)}<span /></div>
      {list.map(node=>{
        const library=state.spaces.find(item=>item.id===node.spaceId),visited=visits.find(r=>r.id===node.id);
        const values={location:<span title={library?.name}>{library?.name||'—'}</span>,owner:<span><UserCircle size={18} weight="fill"/>{memberName(state,responsibleId(node))}</span>,createdAt:node.createdAt?formatTime(node.createdAt):'—',updatedAt:node.updatedAt?formatTime(node.updatedAt):'—',visitedAt:visited?(visited.visitedAt?formatTime(visited.visitedAt):'更早访问'):'—'};
        return <div role="button" aria-label={`打开 ${node.name}`} tabIndex={0} className="knowledge-document-row home-document-row" style={grid} key={node.id} onClick={()=>onOpen(node.id)} onKeyDown={e=>{if(e.target===e.currentTarget&&e.key==='Enter')onOpen(node.id);}}><span><ContentIcon node={node}/><span title={node.name}>{node.name}</span>{node.creationDraft?<span className="creation-draft-badge">新建草稿</span>:null}</span>{columns.map(column=><span key={column.id} data-column={column.id}>{values[column.id]}</span>)}<FileMenu state={state} node={node} userId={userId} onAction={onAction}/></div>;
      })}
    </div></div>
    {!list.length && <Empty title={query.trim()?"没有找到相关内容":tab==="recent"?"还没有访问记录":tab==="favorite"?"还没有收藏":tab==="shared"?"暂无与我共享的内容":"还没有共享内容"} body={query.trim()?"换一个关键词试试。":tab==="favorite"?"在文件或文件夹菜单中点击收藏，便于下次快速打开。":tab==="mine"?"给自己的内容添加协作者后，会显示在这里。":tab==="shared"?"其他人与你定向共享的内容会显示在这里。":"打开知识库中的内容，开始使用。"} />}
  </>;
}

function SpaceAiDrawer({ state, userId, space, targetId, onOpen, onClose,open=true }) {
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState([]);
  const [overviewOpen, setOverviewOpen] = useState(true);
  const [error,setError]=useState('');
  const conversationRef=useRef(null);
  useLayoutEffect(()=>{
    const root=conversationRef.current;
    if(!root||!messages.length)return;
    scrollDocumentAiToLatestTurn(root);
  },[messages]);
  const scope=current=>{
    const target=targetId?current.nodes.find(node=>node.id===targetId):null;
    const library=current.spaces.find(item=>item.id===(target?.spaceId||space.id));
    const allowed=targetId?activeNode(current,target)&&contentRights(current,target,userId).view:!!library&&!library.deletedAt&&librariesForView(current,userId).some(item=>item.id===library.id);
    const ids=target?(target.type==='folder'?contentTree(current,target):new Set([target.id])):null;
    return {target,library,allowed,pool:allowed?current.nodes.filter(node=>activeNode(current,node)&&node.type!=='folder'&&node.spaceId===library.id&&(!ids||ids.has(node.id))&&contentRights(current,node,userId).view).map(node=>({...node,body:contentText(node)})):[]};
  };
  const context=scope(state),label=context.allowed?(context.target?.name||context.library?.name):'关联内容不可访问';
  const kind=context.target?(context.target.type==='folder'?'文件夹':'文件'):'知识库';
  const validIds=new Set(context.pool.map(node=>node.id));
  const ask = () => {
    const question = message.trim();
    if (!question) return;
    const latest=loadState(),fresh=scope(latest);
    if(latest.viewAs!==userId||!fresh.allowed){setError('关联内容已删除或权限发生变化，请重新选择可访问的内容。');return;}
    const answer = mockAnswer(latest, userId, fresh.pool, question, fresh.target?.type==='folder'?null:fresh.target);
    setMessages(current=>[...current,{question,answer}]);setError('');setMessage("");setOverviewOpen(false);
  };
  return <aside id="knowledge-context-ai-drawer" hidden={!open} aria-hidden={!open} className="knowledge-detail-ai-drawer document-ai-panel" aria-label="AI 对话">
    <header className="document-ai-header"><strong><Sparkle size={18} weight="fill" />问AI</strong><div><button type="button" aria-label="收起 AI 面板" onClick={onClose}><X size={19} /></button></div></header>
    <div ref={conversationRef} className="conversation-scroll document-ai-conversation-scroll"><article className="conversation-body">
      <section className="document-ai-overview"><button className="document-ai-section-title" type="button" onClick={()=>setOverviewOpen(value=>!value)}><span>知识概览<Sparkle size={13} weight="fill" /></span><CaretDown size={16} className={overviewOpen?'':'closed'} /></button>{overviewOpen&&<><p>当前已关联{kind}<strong>{label}</strong>。回答仅引用该范围内你可查看的文件，以下为模拟回答。</p><div className="document-ai-related"><span>相关知识</span><div className="context-ai-knowledge" title={label}>{context.target?<ContentIcon node={context.target} size={16}/>:<Books size={16}/>}<span>{label}</span></div></div></>}</section>
      {messages.map((item,index)=>{const allowed=context.allowed&&item.answer.citations.every(cite=>validIds.has(cite.id));return <div key={index}><div className="question-bubble">{item.question}</div><div className="answer-block"><div className="answer-brand"><span><Robot size={18} /></span><div><strong>知识库助手</strong><small>{assistantNote(item.answer)}</small></div></div><p>{allowed?item.answer.text:'来源权限或关联范围已变化，此回答暂不可查看。'}</p><div className="kb-citations">{allowed&&item.answer.citations.map(cite=><button key={cite.id} type="button" onClick={()=>{const current=loadState(),fresh=scope(current);if(current.viewAs===userId&&fresh.pool.some(node=>node.id===cite.id))onOpen(cite.id);else setError('来源已不可访问，请重新提问。');}}>{cite.name}</button>)}</div></div></div>;})}
      {!messages.length&&<div className="document-ai-empty"><Robot size={28}/><strong>针对当前{kind}提问</strong><p>{context.allowed?'输入问题，回答将附上可访问的来源。':'关联内容已删除或当前没有查看权限。'}</p></div>}
    </article></div>
    <div className="composer conversation-composer document-ai-system-composer">
      {error&&<p className="access-error" role="alert">{error}</p>}
      <textarea aria-label="向AI提问" disabled={!context.allowed} value={message} onChange={event=>setMessage(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();ask();}}} placeholder="继续追问，回答会带来源" />
      <div className="composer-bottom"><div className="composer-tools"><span className="kb-sim-note" title={label}>模拟 · 当前{kind}</span></div><div className="send-tools"><button type="button" className="send" aria-label="发送" disabled={!message.trim()||!context.allowed} onClick={ask}><ArrowUp size={22} weight="bold" /></button></div></div>
    </div>
    <p className="ai-content-disclaimer">{ASK_DISCLAIMER}</p>
  </aside>;
}

function RecyclePage({state,userId,update,setConfirm,say}){
  const [error,setError]=useState(''),[restoring,setRestoring]=useState(''),[search,setSearch]=useState('');
  useEffect(()=>{setRestoring('');setError('');setSearch('');},[userId]);
  const deletedLibraries=state.spaces.filter(space=>space.deletedAt&&libraryRights(state,space,userId,true).manage);
  const deleted=state.nodes.filter(node=>!state.spaces.find(space=>space.id===node.spaceId)?.deletedAt&&node.deletedAt&&contentRights(state,node,userId,true).manage&&!state.nodes.some(p=>p.id===node.parentId&&p.spaceId===node.spaceId&&p.deletedAt&&p.deleteBatch&&p.deleteBatch===node.deleteBatch));
  const query=search.trim();
  const visibleLibraries=deletedLibraries.filter(library=>matchesRecycleQuery(recycleLibraryHaystack(state,library),query));
  const visibleNodes=deleted.filter(node=>matchesRecycleQuery(recycleNodeHaystack(state,node),query));
  const run=(recipe,result)=>{try{update(current=>{if(current.viewAs!==userId)throw Error('当前用户已变化，请重新操作');return recipe(current);});setError('');if(result)say(result.text,result.target);}catch(err){setError(err.message);}};
  const restore=node=>{
    if(restoreNeedsLocation(state,node,userId)){setRestoring(node.id);return;}
    setConfirm({title:'恢复原内容',body:`将恢复到原位置，并按当前知识库规则和权限提供访问，不创建副本。`,action:()=>run(current=>restoreContent(current,node.id,userId),{text:'内容已恢复',target:{entity:'node',id:node.id}})});
  };
  const selected=state.nodes.find(n=>n.id===restoring&&n.deletedAt);
  const isEmpty=!deleted.length&&!deletedLibraries.length;
  const noMatches=!isEmpty&&!visibleLibraries.length&&!visibleNodes.length;
  return <><header className="knowledge-header"><div><h1>回收站</h1></div><label><MagnifyingGlass size={17}/><input aria-label="搜索回收站" placeholder="搜索回收站" value={search} onChange={e=>setSearch(e.target.value)}/></label></header>{error&&<p className="access-error" role="alert">{error}</p>}
    {isEmpty&&<Empty title="回收站是空的" body="删除内容后会出现在这里。"/>}
    {noMatches&&<Empty title="没有找到相关内容" body="请调整关键词，搜索仅覆盖回收站内已删除的内容。"/>}
    {!isEmpty&&!noMatches&&<div className="knowledge-document-table recycle-table"><div className="knowledge-document-row recycle-row head"><span>名称 / 原位置</span><span>删除时间</span><span>历史创建人</span><span className="recycle-actions-heading">操作</span></div>{visibleLibraries.map(library=><div className="knowledge-document-row recycle-row" data-recycled-library={library.id} key={library.id}>
      <div className="recycle-item-main"><Books size={23} className="recycle-item-icon"/><div className="recycle-item-copy"><div className="recycle-name-line"><strong title={library.name}>{library.name}</strong></div><div className="recycle-location" title={`原位置：${recycleLibraryLocation(library)}`}>原位置：{recycleLibraryLocation(library)}</div></div></div>
      <span className="recycle-time">{formatTime(library.deletedAt)}</span><span className="recycle-creator" title={memberName(state,creatorId(library))}>{memberName(state,creatorId(library))}</span>
      <div className="recycle-row-actions"><button className="recycle-icon-action" type="button" aria-label="恢复" title="恢复" onClick={()=>setConfirm({title:'恢复知识库',body:'恢复知识库及本次一起删除的内容。原来单独删除的内容仍保留在回收站，权限按恢复时的组织授权生效。',action:()=>run(current=>restoreLibrary(current,library.id,userId),{text:'知识库已恢复',target:{entity:'space',id:library.id}})})}><ArrowCounterClockwise size={17}/></button><button className="recycle-icon-action recycle-delete" type="button" aria-label="删除" title="删除" onClick={()=>setConfirm({title:'彻底删除知识库',body:LIBRARY_PERMANENT_DELETE_COPY,action:()=>run(current=>permanentlyDeleteLibrary(current,library.id,userId))})}><Trash size={17}/></button></div>
    </div>)}{visibleNodes.map(node=>{
      const position=recycleNodeLocation(state,node);
      return <div className="knowledge-document-row recycle-row" key={node.id}>
        <div className="recycle-item-main"><ContentIcon node={node}/><div className="recycle-item-copy"><div className="recycle-name-line"><strong title={node.name}>{node.name}</strong></div><div className="recycle-location" title={`原位置：${position}`}>原位置：{position}</div></div></div>
        <span className="recycle-time">{formatTime(node.deletedAt)}</span><span className="recycle-creator" title={memberName(state,creatorId(node))}>{memberName(state,creatorId(node))}</span>
        <div className="recycle-row-actions"><button className="recycle-icon-action" type="button" aria-label="恢复" title="恢复" onClick={()=>restore(node)}><ArrowCounterClockwise size={17}/></button><button className="recycle-icon-action recycle-delete" type="button" aria-label="删除" title="删除" onClick={()=>setConfirm({title:'彻底删除原内容',body:contentPermanentDeleteBody(node.type==='folder'),action:()=>run(current=>{const target=current.nodes.find(n=>n.id===node.id);if(!target?.deletedAt||!contentRights(current,target,userId,true).manage)throw Error('没有管理权限');const ids=contentTree(current,target);if(current.nodes.some(n=>ids.has(n.id)&&!contentRights(current,n,userId,true).manage))throw Error('存在不能管理的子内容，未执行删除');return {...current,nodes:current.nodes.filter(n=>!ids.has(n.id))};})})}><Trash size={17}/></button></div>
      </div>;
    })}</div>}
    {selected&&<RestoreLocationDialog state={state} node={selected} userId={userId} update={update} onClose={()=>setRestoring('')} onSaved={restored=>say('内容已恢复到所选位置',{entity:'node',id:restored.id})}/>}
  </>;
}

function DocumentPage({ navigationGuard, state, update, userId, nodeId, startEditing = false, origin = "", fromFolder = "", say, setConfirm, onOpen, onAction, notice, setNotice,noticeAction,onNoticeView,onNoticePause,onNoticeClose }) {
  const node = state.nodes.find((item) => item.id === nodeId);
  const role = nodeRole(state, node, userId);
  const space = state.spaces.find((item) => item.id === node?.spaceId);
  const [draft, setDraft] = useState(()=>readDocumentDraft(userId,nodeId)?.body??node?.creationDraftBody??node?.body??"");
  const [recoveredDraft,setRecoveredDraft]=useState(!!readDocumentDraft(userId,nodeId)||!!node?.creationDraftBody);
  const draftLoadedFor=useRef(null);
  const storedCreationBody=useRef(node?.creationDraftBody??node?.body??'');
  const isNewDraft=!!node?.creationDraft;
  const [editing, setEditing] = useState((startEditing||!!readDocumentDraft(userId,nodeId)||!!node?.creationDraft) && node?.format!=='file' && role.edit);
  const [saveError, setSaveError] = useState("");
  const [leave, setLeave] = useState(null);
  const baseBody = useRef(readDocumentDraft(userId,nodeId)?.baseBody??node?.body??"");
  const [aiOpen, setAiOpen] = useState(true);
  const [question, setQuestion] = useState("");
  const [documentAttachments,setDocumentAttachments]=useState([]),[selectedQuote,setSelectedQuote]=useState(null),[selectionChrome,setSelectionChrome]=useState(null),[writingCard,setWritingCard]=useState(null),[outlineActive,setOutlineActive]=useState('doc-body'),[activeSlide,setActiveSlide]=useState(0),[now,setNow]=useState(()=>Date.now()),[capsuleStartedAt,setCapsuleStartedAt]=useState(()=>Date.now());
  const questionInputRef=useRef(null);
  const panel=useDocumentPanel(nodeId,role.view&&aiOpen);
  const bodyElement=useRef(null);
  const [messages, setMessages] = useState([]);
  const conversationRef=useRef(null);
  const composerDockRef=useRef(null);
  const syncDocumentAiScroll=(reveal=true)=>{
    const root=conversationRef.current,dock=composerDockRef.current;
    if(!root)return;
    applyDocumentAiDockClearance(root,dock);
    if(!reveal||!messages.length)return;
    scrollDocumentAiToLatestTurn(root,{dock,target:latestDocumentAiRevealTarget(root)});
  };
  const reducedMotionForScroll=prefersReducedMotion();
  const latestRevealKey=messages.length?(()=>{const phase=drawerReplyPhase(messages[messages.length-1].startedAt,now,reducedMotionForScroll);return `${messages.length}:${phase.showAnswer?1:0}:${phase.showChips?1:0}`;})():'0';
  useLayoutEffect(()=>{syncDocumentAiScroll(false);},[aiOpen,selectedQuote,documentAttachments,question]);
  useLayoutEffect(()=>{if(aiOpen)syncDocumentAiScroll(true);},[messages,latestRevealKey,aiOpen]);
  useEffect(()=>{
    const root=conversationRef.current,dock=composerDockRef.current;
    if(!root||!dock||typeof ResizeObserver==='undefined')return;
    const observer=new ResizeObserver(()=>syncDocumentAiScroll(!!messages.length));
    observer.observe(dock);
    return()=>observer.disconnect();
  },[aiOpen,messages.length]);
  const reducedMotion=prefersReducedMotion();
  const capsuleReady=reducedMotion||now-capsuleStartedAt>=CAPSULE_READY_MS;
  const pendingReply=messages.some(item=>drawerReplyPhase(item.startedAt,now,reducedMotion).showChips===false);
  const pendingCapsules=aiOpen&&!messages.length&&!reducedMotion&&now-capsuleStartedAt<CAPSULE_READY_MS;
  const pendingCard=!!(writingCard&&writingCard.status!=='stopped'&&writingCardPhase(writingCard.startedAt,now,reducedMotion)==='generating');
  useEffect(()=>{if(!pendingReply&&!pendingCapsules&&!pendingCard)return;const id=setInterval(()=>setNow(Date.now()),50);return()=>clearInterval(id);},[pendingReply,pendingCapsules,pendingCard]);
  const [toolbarCollapsed, setToolbarCollapsed] = useState(false);
  useEffect(()=>{
    const record=()=>{if(document.visibilityState!=='visible')return;try{const latest=loadState(),current=latest.nodes.find(n=>n.id===nodeId);if(latest.viewAs===userId&&contentRights(latest,current,userId).view)update(s=>visitContent(s,nodeId,userId));}catch{/* Reading remains available if recording a visit fails. */}};
    record();window.addEventListener('focus',record);document.addEventListener('visibilitychange',record);
    return()=>{window.removeEventListener('focus',record);document.removeEventListener('visibilitychange',record);};
  },[nodeId,userId]);
  useEffect(() => { const previous = document.title; document.title = node && role.view ? `${node.name} · ${contentLabel(node)}` : "文档不可用"; return () => { document.title = previous; }; }, [node?.id, node?.name, node?.format, role.view]);
  useEffect(() => { const key=`${userId}:${nodeId}`;if(draftLoadedFor.current===key)return;draftLoadedFor.current=key;const cached=readDocumentDraft(userId,nodeId);setDraft(cached?.body??node?.creationDraftBody??node?.body??'');storedCreationBody.current=node?.creationDraftBody??node?.body??'';baseBody.current=cached?.baseBody??node?.body??'';setEditing((!!cached||startEditing||!!node?.creationDraft)&&node?.format!=='file'&&role.edit);setRecoveredDraft(!!cached||!!node?.creationDraftBody);setMessages([]);setSaveError(''); }, [nodeId,userId]);
  useEffect(()=>{
    if(editing&&(draft!==baseBody.current||isNewDraft)){try{storeDocumentDraft(userId,nodeId,draft,baseBody.current);}catch{setSaveError('草稿暂存失败，请尽快保存；离开页面可能丢失修改。');}}
  },[draft,editing,nodeId,userId]);
  useEffect(()=>{
    if(!editing||!isNewDraft||draft===storedCreationBody.current)return;
    try{update(current=>{const target=current.nodes.find(item=>item.id===nodeId);if(current.viewAs!==userId||!target?.creationDraft||target.draftOwnerId!==userId)throw Error('草稿状态已变化，请核对后保存');if((target.creationDraftBody??target.body??'')!==storedCreationBody.current)throw Error('草稿已在其他标签页变化，本次输入仍保留在当前标签页');return {...current,nodes:current.nodes.map(item=>item.id===nodeId?{...item,creationDraftBody:draft,draftUpdatedAt:new Date().toISOString()}:item)};});storedCreationBody.current=draft;}catch(error){setSaveError(error.message);}
  },[draft,editing,isNewDraft,nodeId,userId]);

  useEffect(()=>{
    const currentHash=window.location.hash;
    const guard=target=>{if(!role.view||!editing||!isNewDraft&&draft===baseBody.current||target===currentHash)return true;setLeave({target});return false;};
    navigationGuard.current=guard;return()=>{if(navigationGuard.current===guard)navigationGuard.current=null;};
  },[editing,draft,nodeId,userId,role.view,isNewDraft]);
  useEffect(() => { if (!editing) { setDraft(node?.body || ""); baseBody.current = node?.body || ""; } }, [node?.body, editing]);
  useEffect(() => { const guard = event => { if (editing && (isNewDraft||draft !== baseBody.current)) { event.preventDefault(); event.returnValue = ""; } }; window.addEventListener("beforeunload", guard); return () => window.removeEventListener("beforeunload", guard); }, [editing, draft,isNewDraft]);
  useEffect(()=>{setDocumentAttachments([]);setSelectedQuote(null);setSelectionChrome(null);setWritingCard(null);setOutlineActive('doc-body');setActiveSlide(0);setQuestion('');setMessages([]);setCapsuleStartedAt(Date.now());setNow(Date.now());},[nodeId,userId]);
  useEffect(()=>{
    if(!role.view){setSelectedQuote(null);setSelectionChrome(null);if(!writingCard)setWritingCard(null);}
  },[state,userId,nodeId]);
  if (!node || !can(role, "view")) return <div className="knowledge-doc-shell"><Empty title="看不到这篇文档" body="它可能已删除，或当前身份没有权限。" /></div>;
  const view = validView(state, space, userId, origin);
  const backUrl = spaceUrl(space.id, view, node.parentId);
  const editable = can(role, "edit") && node.format !== 'file';
  const clearEditRoute = () => window.history.replaceState(null, "", `${window.location.href.split("#")[0]}#/doc/${nodeId}?view=${view}${node.parentId ? `&folder=${node.parentId}` : ""}`);
  const save = () => {
    try {
      update(current => {
        const latest = current.nodes.find(item => item.id === node.id);
        if (current.viewAs!==userId || !latest || latest.deletedAt || !can(nodeRole(current, latest, userId), "edit")) throw Error("当前文档已不可编辑，请保留本次内容并核对权限。");
        if ((latest.body || "") !== baseBody.current) throw Error("其他标签页已更新正文，本次内容尚未覆盖。请先保留修改，再重新打开核对。");
        if(latest.creationDraft&&(latest.creationDraftBody??latest.body??'')!==storedCreationBody.current)throw Error('草稿已在其他标签页变化，请先核对，未覆盖原草稿');
        const committed=commitCreationDraft(current,latest,userId);
        return {...current,nodes:current.nodes.map(item=>item.id===node.id?{...committed,body:draft,updatedAt:new Date().toISOString()}:item)};
      });
      removeDocumentDraft(userId,nodeId);setRecoveredDraft(false);baseBody.current = draft; setEditing(false); setSaveError(""); clearEditRoute(); say("已保存"); return true;
    } catch (error) { setSaveError(error.message || "保存失败，请重试"); return false; }
  };
  const discard = () => { removeDocumentDraft(userId,nodeId);setRecoveredDraft(false);setDraft(node.body || ""); baseBody.current = node.body || ""; setEditing(false); setSaveError(""); clearEditRoute(); };
  const abandonNew=()=>{try{update(current=>{if(current.viewAs!==userId)throw Error('当前用户已变化');return abandonCreationDraft(current,nodeId,userId);});removeDocumentDraft(userId,nodeId);navigationGuard.current=null;const target=leave?.target;setLeave(null);if(target)window.location.hash=target;else go(backUrl);return true;}catch(error){setSaveError(error.message);return false;}};
  const startEdit = () => { const latest=loadState(),current=latest.nodes.find(n=>n.id===node.id),reason=actionReason(latest,current,userId,"edit");if(reason){say(reason);return;}setDraft(current.body || ""); baseBody.current = current.body || ""; setEditing(true); setSaveError(""); };
  const continueNavigation=()=>{const target=leave==='back'?`#${backUrl}`:leave?.target;navigationGuard.current=null;setLeave(null);if(target)window.location.hash=target;};
  const captureSelection=event=>{
    if(!role.view||writingCard)return;
    if(event.target.closest?.('.doc-selection-toolbar, .doc-selection-ask-popup, .doc-writing-result-card, .document-ai-panel, .document-outline, .document-window-bar, .document-format-toolbar, .document-status-bar'))return;
    const fallbackBox=()=>({left:0,top:0,right:0,bottom:0,width:0,height:0});
    const readBox=(value)=>{try{return value&&typeof value.getBoundingClientRect==='function'?value.getBoundingClientRect():fallbackBox();}catch{return fallbackBox();}};
    let text='',box,range,field=event.target.closest?.('textarea,input'),start=-1,end=-1;
    if(field&&bodyElement.current?.contains(field)&&typeof field.selectionStart==='number'){
      start=field.selectionStart;end=field.selectionEnd;text=field.value.slice(start,end);box=readBox(field);
    }else{
      const selection=window.getSelection();if(!selection?.rangeCount||!bodyElement.current?.contains(selection.anchorNode)||!bodyElement.current?.contains(selection.focusNode))return;
      text=selection.toString();range=selection.getRangeAt(0).cloneRange();box=readBox(range);if(!box.width&&!box.height)box=readBox(bodyElement.current);
    }
    if(!text.trim()){setSelectionChrome(null);return;}
    const rect={left:box.left,top:box.top,right:box.right,bottom:box.bottom,width:box.width,height:box.height};
    setSelectionChrome({id:Date.now(),text,range,field,start,end,box:rect});
  };
  const copySelection=async()=>{
    try{
      const text=selectionChrome?.text||selectedQuote?.text||'';
      const latest=loadState();
      if(latest.viewAs!==userId||!contentRights(latest,latest.nodes.find(n=>n.id===node.id),userId).download)throw Error('当前没有复制权限');
      if(!text)throw Error('当前没有可复制的选区');
      if(!navigator.clipboard?.writeText)throw Error('浏览器暂不支持复制');
      await navigator.clipboard.writeText(text);say('已复制选中文字');
    }catch(error){say(error.message);}
  };
  const ask = value => {
    const text=(value??question).trim();if(!text)return;
    const latest=loadState(),current=latest.nodes.find(n=>n.id===node.id);
    if(latest.viewAs!==userId||!contentRights(latest,current,userId).view){say('当前文档已不可访问，请重新打开');return;}
    const quote=selectedQuote?.text||'';
    const answer=selectedQuote&&/改写|润色|重写|优化/.test(text)
      ?{...rewriteSuggestion(selectedQuote.text),citations:[{id:current.id,name:current.name}],note:`已引用 ${current.name}`,outcome:'hit',step2Note:STEP2_HIT}
      :documentDrawerAnswer(text,current);
    setMessages(items=>[...items,{question:text,quote,attachments:documentAttachments.map(file=>file.name),answer,startedAt:Date.now()}]);
    setQuestion('');setSelectedQuote(null);setSelectionChrome(null);setAiOpen(true);setNow(Date.now());
  };
  const applyWritingToBody=(mode,text)=>{
    if(!writingCard)return;
    if(!role.edit){setWritingCard(current=>current?{...current,error:UNAUTHORIZED_EDIT}:current);return;}
    const source=editing?draft:(node.body||'');
    const hint=typeof writingCard.start==='number'&&writingCard.start>=0?writingCard.start:-1;
    const result=mode==='replace'?replaceSelectedText(source,writingCard.quote,text,hint):insertAfterSelectedText(source,writingCard.quote,text,hint);
    if(!result.ok){setWritingCard(current=>current?{...current,error:UNAUTHORIZED_EDIT}:current);return;}
    if(editing)setDraft(result.body);
    else update(current=>({...current,nodes:current.nodes.map(item=>item.id===node.id?{...item,body:result.body,updatedAt:new Date().toISOString()}:item)}));
    setWritingCard(null);window.getSelection()?.removeAllRanges?.();
  };
  const plainText = contentText(node, editing ? draft : node.body);
  const paragraphs=plainText.split(/\r?\n/).filter(line=>line.trim());
  const outline=documentOutline(node,editing?draft:node.body||'').filter(item=>!editing||!item.id.startsWith('doc-section-')),sections=documentSections(node,editing?draft:node.body||'');
  const jumpTo=item=>{if(item.slide!==undefined)setActiveSlide(item.slide);setOutlineActive(item.key||item.id);requestAnimationFrame(()=>scrollDocumentSection(bodyElement.current?.closest('.document-scroll-area'),bodyElement.current?.querySelector(`[id="${item.id==='doc-body'&&!editing&&!['sheet','slides','file'].includes(node.format)&&paragraphs.length<=1?'doc-summary':item.id}"]`)));};
  return <div className="knowledge-doc-shell">
    <header className="document-window-bar document-chrome-bar">
        <div className="document-window-title"><ContentIcon node={node} size={20} /><DocumentTitle key={node.id} state={state} node={node} userId={userId} update={update} editable={role.edit}/></div>
        <div className="document-window-actions">
          <span className="new-saved-status" role="status">{isNewDraft?"新建草稿 · 首次保存后生效":editing ? draft !== baseBody.current ? "有未保存修改" : "编辑中" : "已保存"}</span><span>{formatTime(node.updatedAt)}</span>
          {editing && <><button type="button" onClick={() => isNewDraft||draft !== baseBody.current ? setLeave("cancel") : discard()}>{isNewDraft?'放弃新建':'取消编辑'}</button><button type="button" onClick={save}>保存</button></>}
          <button type="button" aria-label="问 AI" onClick={() => setAiOpen(v=>!v)}><Sparkle size={18} />AI</button>
          <FileMenu state={state} node={node} userId={userId} context="document" editing={editing} onAction={(action,item)=>{if(action==='edit')startEdit();else if(action==='ai'){setAiOpen(true);}else onAction(action,item);}}/>
        </div>
    </header>
    <main className="standalone-document-page document-editor-area">
      {recoveredDraft&&editing&&<p className="draft-recovered-note" role="status">已恢复本标签页未保存的草稿，请核对后保存。</p>}
      {saveError && <p className="new-document-error" role="alert">{saveError}</p>}
      <div className={`document-format-toolbar ${toolbarCollapsed&&node.format!=='file' ? "collapsed" : ""}`} role="toolbar" aria-label="文档编辑工具栏">
        <div className="document-toolbar-controls">
          {node.format==='file'?<div className="uploaded-preview-toolbar"><File size={17}/><span>文件预览</span><small>此文件不可在线编辑，下载等操作请使用右上角菜单。</small></div>:<>
          <button type="button" disabled title="暂不支持此编辑操作"><List size={19} />菜单</button><button type="button" disabled title="暂不支持此编辑操作"><Plus size={18} weight="bold" />插入</button><button type="button" onClick={() => ask("请总结这篇文档")}><Sparkle size={18} />AI 创作</button><span className="document-toolbar-divider" />
          <button type="button" disabled title="暂不支持此排版操作" aria-label="撤销"><ArrowCounterClockwise size={18} /></button><button type="button" disabled title="暂不支持此排版操作" aria-label="重做"><ArrowClockwise size={18} /></button><button type="button" disabled title="暂不支持此排版操作" aria-label="格式刷"><PaintRoller size={18} /></button><button type="button" disabled title="暂不支持此排版操作" aria-label="清除格式"><Eraser size={18} /></button><span className="document-toolbar-divider" />
          <button type="button" disabled title="暂不支持此排版操作">默认<CaretDown size={13} /></button><button type="button" disabled title="暂不支持此排版操作">正文<CaretDown size={13} /></button><button type="button" disabled title="暂不支持此排版操作">16<CaretDown size={13} /></button><span className="document-toolbar-divider" />
          {[["bold", "B"], ["italic", "I"], ["underline", "U"], ["strike", "S"]].map(([id, label]) => <button key={id} type="button" disabled title="暂不支持此排版操作"><strong>{label}</strong></button>)}
          <span className="document-toolbar-divider" />
          <button type="button" disabled title="暂不支持此排版操作" aria-label="项目列表"><List size={18} /></button><button type="button" disabled title="暂不支持此排版操作" aria-label="编号列表"><ListNumbers size={18} /></button><button type="button" disabled title="暂不支持此排版操作" aria-label="任务列表"><CheckSquare size={18} /></button><button type="button" disabled title="暂不支持此排版操作" aria-label="链接"><LinkSimple size={18} /></button>
          <button type="button" disabled title="暂不支持此排版操作" aria-label="行距"><ArrowsDownUp size={18} /></button><button type="button" disabled title="暂不支持此排版操作" aria-label="对齐"><TextAlignLeft size={18} /></button><button type="button" disabled title="暂不支持此排版操作" aria-label="减少缩进"><TextOutdent size={18} /></button><button type="button" disabled title="暂不支持此排版操作" aria-label="增加缩进"><TextIndent size={18} /></button>
          </>}
        </div>
        {node.format!=='file'&&<button className="document-toolbar-collapse" type="button" aria-label={toolbarCollapsed ? "展开工具栏" : "收起工具栏"} onClick={() => setToolbarCollapsed((value) => !value)}><CaretDown size={20} /></button>}
      </div>
      <div ref={panel.workspace} className={`document-workspace doc-interactive-workspace${aiOpen ? "" : " ai-panel-closed"}`} style={{'--document-ai-width':`${panel.width}px`}}>
        <aside className="document-outline" aria-label="文档大纲">
          <div><strong>大纲</strong><button type="button" aria-label="收起大纲"><X size={17} /></button></div>
          <p>{node.name}</p>
          <nav>{outline.map(item=><button type="button" key={item.key||item.id} className={`${outlineActive===(item.key||item.id)?'active':''} ${item.id.startsWith('doc-section')?'is-subsection':''}`} title={item.label} onClick={()=>jumpTo(item)}>{item.label}</button>)}<button type="button" className={outlineActive==='doc-permissions'?'active':''} onClick={()=>jumpTo({id:'doc-permissions'})}>权限说明</button></nav>
        </aside>
        <section className="document-scroll-area">
          <article ref={bodyElement} className="document-sheet" onMouseUp={captureSelection}>
            <h1>{node.name}</h1>
            <div id="doc-permissions" className="document-meta"><UserCircle size={18} />{memberName(state, responsibleId(node))} · {responsibleId(node) === userId ? "所有者" : roleLabel(role)}<span /><Clock size={18} />{formatTime(node.updatedAt)}{node.permissionMode==='custom'?" · 自定义权限":" · 继承权限"}</div>
            {node.format==='file'?<div id="doc-body"><UploadedFilePreview key={node.id} node={node} canDownload={role.download}/></div>:['sheet','slides'].includes(node.format)?<div id="doc-body"><SimpleContentEditor key={node.id} format={node.format} value={editing?draft:node.body} editing={editing} onChange={setDraft} activeIndex={activeSlide} onActiveChange={setActiveSlide}/></div>:<><section className="document-summary" id="doc-summary"><h2>{node.faq?'标准问答':'文档摘要'}</h2><p>{paragraphs[0]||'这篇文档还没有正文。'}</p></section><div id="doc-body">{editing?<textarea className="kb-body" aria-label="文档正文" value={draft} onChange={event=>setDraft(event.target.value)} placeholder="开始撰写正文…"/>:sections.map(section=><section className="document-report-section" id={section.id} key={section.id}>{section.heading?<h2>{section.heading}</h2>:<p>{section.text}</p>}</section>)}</div></>}

          </article>
        </section>
        {aiOpen&&<aside className={`document-ai-panel ${selectedQuote||documentAttachments.length?'has-ai-context':''}`} aria-label="AI 对话">
          <div className="document-ai-resize-handle" role="separator" tabIndex={0} aria-label="调整 AI 面板宽度" aria-orientation="vertical" aria-valuemin={280} aria-valuemax={panel.maximum} aria-valuenow={panel.width} onPointerDown={panel.startResize} onKeyDown={panel.resizeKey}/>
          <header className="document-ai-header"><strong><Sparkle size={18} weight="fill"/>问AI</strong><div><button type="button" aria-label="关闭 AI 面板" onClick={()=>setAiOpen(false)}><X size={19}/></button></div></header>
          <div ref={conversationRef} className="conversation-scroll document-ai-conversation-scroll"><article className="conversation-body">
            {messages.map((item, index) => <div className="document-ai-turn" key={index}><div className="question-bubble">{item.quote?<span className="doc-message-quote">{item.quote}</span>:null}{item.question}{!!item.attachments?.length&&<div className="doc-message-context">{item.attachments.filter(Boolean).join(' · ')}</div>}</div><DocumentAskReply message={item} now={now} onOpen={onOpen} answerAllowed={answerAllowed} state={state} userId={userId}/></div>)}
            {!messages.length && <section className="document-ai-guess" aria-label="猜您想问" aria-busy={!capsuleReady}><h2 className="document-ai-guess-title">猜您想问</h2>{capsuleReady?<div className="document-ai-capsules">{capsulesForDocument(node).map((item,index)=><button type="button" className={`document-ai-capsule${reducedMotion?'':' is-entering'}`} style={reducedMotion?undefined:{animationDelay:`${index*50}ms`}} key={item} onClick={()=>ask(item)}><span className="document-ai-capsule-label">{item}</span></button>)}</div>:<div className="document-ai-capsule-skeletons" aria-hidden="true"><span className="document-ai-skeleton"/><span className="document-ai-skeleton"/><span className="document-ai-skeleton"/><span className="document-ai-skeleton"/><span className="document-ai-skeleton"/></div>}</section>}
          </article></div>
          <div className="document-ai-composer-dock" ref={composerDockRef}>
            <div className="document-ai-file-tag" aria-label={`当前提问范围：${node.name}`} title={node.name}><ContentIcon node={node} size={16}/><span>{node.name}</span></div>
            <div className="composer conversation-composer document-ai-system-composer doc-interactive-composer">
            {(selectedQuote||documentAttachments.length>0)&&<div className="doc-composer-context">{selectedQuote&&<div className="doc-selection-quote" aria-label="引用的文档内容"><span>{selectedQuote.text}</span><button type="button" aria-label="移除引用内容" onClick={()=>setSelectedQuote(null)}><X size={12}/></button></div>}{!!documentAttachments.length&&<div className="doc-ai-attachments" aria-label="本地附件">{documentAttachments.map(file=><div className="doc-ai-attachment" key={`${file.name}:${file.size}:${file.lastModified}`}><FileText size={18}/><span><strong title={file.name}>{file.name}</strong><small>{file.size<1024?`${file.size} B`:`${(file.size/1024).toFixed(1)} KB`}</small></span><button type="button" aria-label={`移除附件 ${file.name}`} onClick={()=>setDocumentAttachments(files=>files.filter(item=>item!==file))}><X size={12}/></button></div>)}</div>}</div>}
            <textarea ref={questionInputRef} value={question} onChange={event=>setQuestion(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();ask();}}} placeholder={DOC_PLACEHOLDER}/>
            <div className="composer-bottom"><div className="composer-tools"></div><div className="send-tools"><button type="button" className="send" aria-label="发送" disabled={!question.trim()} onClick={()=>ask()}><ArrowUp size={22} weight="bold"/></button></div></div>
          </div>
          </div>
        </aside>}
      </div>
      <footer className="document-status-bar" aria-label="文档状态栏">
        <div className="document-status-left"><button type="button">{node.format === "slides" ? `幻灯片：共 ${parseContent("slides", editing ? draft : node.body).slides.length} 页` : node.format === "sheet" ? "工作表：1" : "页面：1/1"}</button><button type="button">字数：{plainText.replace(/\s/g, "").length}</button><button type="button">权限：{roleLabel(role)}</button>{!editable && <button className="status-warning" type="button"><Warning size={14} weight="fill" />只读</button>}</div>
        <div className="document-status-right"><button type="button" aria-label="阅读视图"><Eye size={17} /></button><button className="active" type="button" aria-label="页面视图"><Note size={17} /></button><button type="button" aria-label="大纲视图"><List size={17} /></button><button type="button" aria-label="网页视图"><Globe size={17} /></button><button type="button" aria-label="编辑模式"><PencilLine size={17} /></button><button type="button" aria-label="适应窗口"><CornersOut size={17} /></button><button className="zoom-value" type="button">100%<CaretDown size={11} /></button><button type="button" aria-label="缩小">−</button><input aria-label="缩放比例" type="range" min="50" max="200" defaultValue="100" /><button type="button" aria-label="放大">＋</button><button type="button" aria-label="全屏"><ArrowsOutSimple size={17} /></button></div>
      </footer>
    </main>
    {(selectionChrome||writingCard)&&<DocumentSelectionLayer selection={writingCard?null:selectionChrome} writingCard={writingCard} canCopy={role.download} drawerOpen={aiOpen} sheet={bodyElement.current} now={now} onCopy={copySelection} onRewrite={()=>{if(!selectionChrome)return;setSelectedQuote({nodeId:node.id,text:selectionChrome.text});setQuestion(current=>current||'请润色这段内容，保持原意。');setAiOpen(true);setSelectionChrome(null);requestAnimationFrame(()=>requestAnimationFrame(()=>{const field=questionInputRef.current;if(!field)return;field.focus();const end=field.value.length;field.setSelectionRange(end,end);}));}} onDismissSelection={()=>setSelectionChrome(null)} onInsertToDialog={()=>{if(!selectionChrome)return;setSelectedQuote({nodeId:node.id,text:selectionChrome.text});setAiOpen(true);setSelectionChrome(null);requestAnimationFrame(()=>questionInputRef.current?.focus());}} onStartWriting={({question:askText,quote,range,field,start,end,box})=>{setWritingCard({status:'generating',question:askText,quote,range,field,start,end,box,node,startedAt:Date.now(),result:writingCardAnswer(askText,quote,node),error:''});setSelectionChrome(null);setNow(Date.now());}} onStopWriting={()=>setWritingCard(current=>current&&current.status!=='done'?{...current,status:'stopped'}:current)} onCloseWriting={()=>setWritingCard(null)} onReplace={(text)=>applyWritingToBody('replace',text)} onInsertIntoDoc={(text)=>applyWritingToBody('insert',text)}/>}
    {leave&&<DocumentLeaveDialog isNewDraft={isNewDraft} error={saveError} onClose={()=>setLeave(null)} onDiscard={()=>{if(isNewDraft)abandonNew();else{discard();continueNavigation();}}} onSave={()=>{if(save())continueNavigation();}}/>}
    {notice&&<KnowledgeNotice text={notice} onClose={onNoticeClose} onView={noticeAction?onNoticeView:undefined} onPause={onNoticePause}/>} 
  </div>;
}

function DocumentLeaveDialog({isNewDraft,error,onClose,onDiscard,onSave}){
  const root=useRef(null);useLocationDialog(root,onClose);
  return <div className="knowledge-product-dialog-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}><section ref={root} className="knowledge-product-dialog" role="dialog" aria-modal="true" aria-label="未保存的修改"><h2>{isNewDraft?'新建内容尚未保存':'有未保存的修改'}</h2><p>{isNewDraft?'草稿已暂存。首次保存后才按目标目录权限生效；放弃新建将删除此草稿。':'保存后继续，或放弃这次修改。'}</p>{error&&<p role="alert">{error}</p>}<div className="kb-dialog-actions"><button type="button" onClick={onClose}>继续编辑</button><button type="button" onClick={onDiscard}>{isNewDraft?'放弃新建':'放弃修改'}</button><button type="button" onClick={onSave}>保存并继续</button></div></section></div>;
}

function ConfirmDialog({ title, body, action, onClose, confirmText }) {
  const root=useRef(null);useLocationDialog(root,onClose);const deleting=title.includes('删除');
  return <div className="knowledge-product-dialog-backdrop" onMouseDown={onClose}><section ref={root} className="knowledge-product-dialog" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(event) => event.stopPropagation()}><h2>{title}</h2><p>{body}</p><div className="kb-dialog-actions"><button type="button" onClick={onClose}>取消</button><button type="button" className={deleting?'danger-primary':''} onClick={() => { action(); onClose(); }}>{confirmText||(deleting?'删除':'确认')}</button></div></section></div>;
}

