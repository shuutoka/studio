"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronRight, FileArchive, FileText, HardDrive, Home, Images, Import, Library,
  Plus, Save, Scale, Settings,
} from "lucide-react";
import { toast } from "sonner";

import {Navigator} from "./navigator";
import {initialTrail,readTrail,places,visit,type Place} from "@/lib/navigation";
import { RecoveryPanel } from "./recovery-panel";
import { checkpoint,recordDownload,recoveryStatus } from "@/lib/recovery";
import {StudioLinks} from "./universe";
import {universe} from "@/lib/universe";
import {hash} from "@/lib/recovery";
import {loadMedia} from "@/lib/studio-db";
import {assets} from "@/lib/universe";
import {AppPanel} from "./app-panel";
import {createStudioBackup,collectBackup,referencedIds,mergeProjects,type StudioBackup} from "@/lib/project-file";
import { GlobalLibrary } from "@/components/studio/global-library";
import { LegalInformation } from "@/components/studio/legal-information";
import { MediaGallery } from "@/components/studio/media-gallery";
import { SettingsView } from "@/components/studio/settings-view";
import {
  HomeView, LoadingView, ProjectWorkspace, sectionItems, type Section,
} from "@/components/studio/studio-app";
import { useProjectFonts } from "@/components/studio/use-project-fonts";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent,
  SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton,
  SidebarMenuItem, SidebarProvider, SidebarRail, SidebarSeparator, SidebarTrigger,
} from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { playInterfaceSound } from "@/lib/interface-sound";
import { optimizeImage } from "@/lib/image-optimization";
import { downloadStudioBackup, readStudioBackup } from "@/lib/project-file";
import { isShortcutRecorderTarget, matchesShortcut } from "@/lib/shortcuts";
import {
  flushOpenWritingDocuments, saveOpenWritingDocumentSessions,
} from "@/lib/writing-editor-registry";
import {
  deleteMedia, deleteStoredProject, loadProjects, loadSettings, persistMedia,
  protectCreativeMigration, persistWorkspace, replaceLocalStudio,
} from "@/lib/studio-db";
import {
  createBlankProject, createDefaultSettings, createId, PROJECT_TYPE_LABELS,
  type ProjectType, type StudioCharacter, type StudioMedia, type StudioProject,
  type StudioSettings,
} from "@/lib/studio";

type GlobalView = "home" | "library" | "media" | "settings" | "legal";

function firstPageId(project: StudioProject) {
  return project.volumes[0]?.chapters[0]?.pages[0]?.id ?? null;
}

export function StudioAppV3() {
  const [projects, setProjects] = useState<StudioProject[]>([]);
  const [settings, setSettings] = useState<StudioSettings>(createDefaultSettings);
  const [loaded, setLoaded] = useState(false);
  const [startupOpen, setStartupOpen] = useState(true);
  const [startupLegalOpen, setStartupLegalOpen] = useState(false);
  const [backupAvailable, setBackupAvailable] = useState(false);
  const [globalView, setGlobalView] = useState<GlobalView>("home");
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [projectOpen, setProjectOpen] = useState(false);
  const [section, setSection] = useState<Section>("dashboard");
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [settingsDialogOpen, setSettingsDialogOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectType, setNewProjectType] = useState<ProjectType>("manga");
  const [deleteTarget, setDeleteTarget] = useState<StudioProject | null>(null);
  const recoveryProjects = useRef<StudioProject[]>([]);
  const recoverySettings = useRef<StudioSettings>(createDefaultSettings());
  const importInputRef = useRef<HTMLInputElement>(null);
  const selectedPageByProjectRef = useRef(new Map<string, string>());

  const activeProject = useMemo(
    () => projects.find((project) => project.id === activeProjectId) ?? null,
    [projects, activeProjectId],
  );
  const hasUnsavedChanges = settings.revision !== settings.savedRevision ||
    projects.some((project) => project.revision !== project.savedRevision);
  const enabledFonts = settings.customFonts.filter((font) => font.enabled);
  useProjectFonts(enabledFonts);

  const replacing=useRef(false);
  useEffect(()=>{
    const vp=window.visualViewport;
    const root=document.documentElement;
    let width=0, baseline=0;
    function resize(){
      const height=vp?.height??innerHeight;
      if(width!==innerWidth){ width=innerWidth; baseline=innerHeight; }
      baseline=Math.max(baseline,innerHeight);
      const editing=document.activeElement?.matches("[data-v2-ime-host],.superdoc-writing-shell [contenteditable=true]");
      const keyboard=editing && (vp?.scale??1)<=1.05 && baseline-height>Math.min(110,baseline*.22);
      root.style.setProperty("--xp-height",height+"px");
      root.style.setProperty("--mw-top",(vp?.offsetTop??0)+"px");
      root.toggleAttribute("data-writing-keyboard",!!keyboard);
    }
    resize();vp?.addEventListener("resize",resize);
    vp?.addEventListener("scroll",resize);
    document.addEventListener("focusin",resize);
    document.addEventListener("focusout",resize);
    window.addEventListener("resize",resize);
    return ()=>{vp?.removeEventListener("scroll",resize);document.removeEventListener("focusin",resize);document.removeEventListener("focusout",resize);vp?.removeEventListener("resize",resize);window.removeEventListener("resize",resize);};
  },[]);
  const [boardId,setBoardId]=useState<string|null>(null);
  const [trail,setTrail]=useState(initialTrail);
  const [searchTarget,setSearchTarget]=useState<{volumeId:string;text:string;token:number}|null>(null);
  const [appPanel,setAppPanel]=useState(false);
  const all=useMemo(()=>places(projects),[projects]);
  const volume=activeProject?.volumes.find(v=>v.chapters.some(c=>c.pages.some(p=>p.id===selectedPageId)))??activeProject?.volumes[0];
  const item=section==="writing"?volume?.id:section==="notes"?selectedNoteId:section==="characters"?selectedCharacterId:section==="boards"?boardId:null;
  const current=projectOpen&&activeProject?JSON.stringify([activeProject.id,section,item??null]):globalView;
  const previousKey=useRef("");
  const goIndex=useRef<number|undefined>(undefined);
  const navToken=useRef(0);
  const updateReady=useRef(false);
  useEffect(()=>{
    if(!loaded||previousKey.current===current)return;
    previousKey.current=current;
    const index=goIndex.current;
    goIndex.current=undefined;
    queueMicrotask(()=>setTrail(t=>visit(t,current,index)));
  },[current,loaded]);
  useEffect(()=>{
    if(!loaded||trail.index<0)return;
    try{localStorage.setItem("efs:tabs:1",JSON.stringify(trail));}catch{}
  },[trail,loaded]);
  const go=async(p:Place,index?:number,term?:string)=>{
    const seq=++navToken.current;
    if(p.project&&p.project!==activeProjectId&&activeProjectId){
      try{await Promise.all([flushOpenWritingDocuments(),saveOpenWritingDocumentSessions()]);}
      catch{toast.error("Document non enregistré. Changement annulé.");return;}
    }
    if(seq!==navToken.current||replacing.current)return;
    setFocusMode(false);
    if(p.key!==current)goIndex.current=index;
    if(p.global){showGlobal(p.global);return;}
    const project=projects.find(q=>q.id===p.project);
    if(!project||!p.section)return;
    if(project.id!==activeProjectId){
      setSelectedPageId(selectedPageByProjectRef.current.get(project.id)??firstPageId(project));
      setSelectedCharacterId(project.characters[0]?.id??null);setSelectedNoteId(project.notes[0]?.id??null);setBoardId(null);
    }
    setActiveProjectId(project.id);setProjectOpen(true);setSection(p.section);
    if(p.section==="boards")setBoardId(p.item??null);
    if(p.section==="characters")setSelectedCharacterId(p.item??project.characters[0]?.id??null);
    if(p.section==="notes")setSelectedNoteId(p.item??project.notes[0]?.id??null);
    if(p.section==="writing"){
      const v=project.volumes.find(v=>v.id===p.item);
      const page=v?.chapters[0]?.pages[0]?.id;
      if(page){setSelectedPageId(page);selectedPageByProjectRef.current.set(project.id,page);}
      setSearchTarget(v&&term?{volumeId:v.id,text:term,token:seq}:null);
    }
  };
  function closeTab(key:string){
    const remaining=trail.tabs.filter(k=>k!==key);
    if(key===current)void go(remaining.slice().reverse().map(k=>all.find(p=>p.key===k)).find(Boolean)??all[0]);
    setTrail(t=>({...t,tabs:remaining}));
  }
  const [manager,setManager]=useState(false);
  const [access,setAccess]=useState<"waiting"|"locked"|"granted">("waiting");
  const [local,setLocal]=useState("Chargement…");
  const [pending,setPending]=useState(false);
  const [hasPoints,setHasPoints]=useState(false);
  const modified=useRef(new Set<string>());
  const generation=useRef(0);
  const recorded=useRef(0);

  const running=useRef(false);
  const revision=useRef(0);
  const [initialised,setInitialised]=useState(false);
  useEffect(()=>{
    let cancelled=false;
    let release:(()=>void)|undefined;
    if(!navigator.locks){queueMicrotask(()=>setAccess("locked"));return;}
    void navigator.locks.request("enfer-fatal-studio:writer",{ifAvailable:true},async lock=>{
      if(cancelled)return;
      if(!lock){setAccess("locked");return;}
      setAccess("granted");
      await new Promise<void>(resolve=>{release=resolve;});
    }).catch(()=>setAccess("locked"));
    return ()=>{cancelled=true;release?.();};
  },[]);
  useEffect(()=>{
    if(access!=="granted")return;
    let cancelled=false;
    protectCreativeMigration().then(count=>{if(count&&!cancelled)toast.info(count+" projet(s) antérieur(s) : copie avant Creative Universe conservée.");return Promise.all([loadProjects(),loadSettings(),recoveryStatus()]);}).then(([list,prefs,history])=>{
      if(cancelled)return;
      recoveryProjects.current=list.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
      recoverySettings.current=migrateLegacyFonts(list,prefs);
      setHasPoints(history.points.length>0);
      setBackupAvailable(list.length>0||prefs.revision>1);
      if(list.length||prefs.revision>1){
        const saved=readTrail();
        const dest=places(list).find(p=>p.key===saved.history[saved.index]);
        setTrail(saved);
        if(dest?.global)setGlobalView(dest.global);
        const project=list.find(p=>p.id===dest?.project);
        if(project&&dest?.section){
          setActiveProjectId(project.id);setProjectOpen(true);setSection(dest.section);
          const page=project.volumes.find(v=>v.id===dest.item)?.chapters[0]?.pages[0]?.id??firstPageId(project);
          selectedPageByProjectRef.current.set(project.id,page);setSelectedPageId(page);
          setSelectedNoteId(dest.section==="notes"?dest.item??null:project.notes[0]?.id??null);
          setSelectedCharacterId(dest.section==="characters"?dest.item??null:project.characters[0]?.id??null);
          setBoardId(dest.section==="boards"?dest.item??null:null);
        }
        setProjects(list);setSettings(recoverySettings.current);setLoaded(true);setStartupOpen(false);
      }
      setInitialised(true);
    }).catch(()=>{if(!cancelled){setInitialised(true);toast.error("Lecture impossible : vérifiez votre historique.");}});
    return ()=>{cancelled=true;};
  },[access]);
  useEffect(()=>{
    function dirty(e:Event){modified.current.add((e as CustomEvent<string>).detail);generation.current++;setPending(true);}
    function saved(e:Event){modified.current.delete((e as CustomEvent<string>).detail);setPending(modified.current.size>0);}
    function media(){generation.current++;}
    window.addEventListener("studio-dirty",dirty);window.addEventListener("studio-media",media);
    window.addEventListener("studio-committed",saved);
    return ()=>{window.removeEventListener("studio-dirty",dirty);window.removeEventListener("studio-media",media);window.removeEventListener("studio-committed",saved);};
  },[]);
  const lastState=useRef<{projects:StudioProject[];settings:StudioSettings}|null>(null);
  useEffect(()=>{
    if(!loaded)return;
    const previous=lastState.current;
    lastState.current={projects,settings};
    if(previous&&(previous.settings.revision!==settings.revision||
      previous.projects.length!==projects.length||
      projects.some((p,i)=>previous.projects[i]?.id!==p.id||previous.projects[i]?.revision!==p.revision))) generation.current++;
    const token=++revision.current;
    if(!previous&&projects===recoveryProjects.current&&settings===recoverySettings.current){
      queueMicrotask(()=>setLocal("Enregistré localement"));return;
    }
    queueMicrotask(()=>setLocal("Modifications non enregistrées"));
    const timer=window.setTimeout(()=>{
      if(replacing.current)return;
      setLocal("Enregistrement…");
      void persistWorkspace(projects,settings).then(()=>{
        if(token===revision.current)setLocal("Enregistré localement");
      }).catch(()=>{setLocal("Échec de l’enregistrement");toast.error("Stockage local indisponible : exportez vos données.");});
    },350);
    return ()=>window.clearTimeout(timer);
  },[projects,settings,loaded]);

  const snapshot=useCallback(async()=>{
    const docs=await flushOpenWritingDocuments();
    if(modified.current.size)throw new Error("Écriture en cours. Réessayez après l’enregistrement.");
    const list=projects.map(p=>({...p,volumes:p.volumes.map(v=>({...v,...docs.get(v.id)}))}));
    return collectBackup(list,settings);
  },[projects,settings]);

  const makePoint=useCallback(async(auto:boolean)=>{
    if(running.current||replacing.current)throw new Error("Une sauvegarde est déjà en cours.");
    running.current=true;
    try{
      const current=generation.current;
      const data=await snapshot();
      const index=await checkpoint(data,auto?"Automatique":"Manuel",auto);
      recorded.current=current;
      setHasPoints(index.points.length>0);
    }finally{running.current=false;}
  },[snapshot]);
  const tick=useRef<()=>void>(()=>{});
  useEffect(()=>{
    tick.current=()=>{
      if(!loaded||document.hidden||running.current||replacing.current||recorded.current===generation.current)return;
      void makePoint(true).catch(e=>toast.error("Point automatique non créé : "+e.message));
    };
  },[loaded,makePoint]);
  useEffect(()=>{
    const timer=window.setInterval(()=>tick.current(),30000);
    return ()=>window.clearInterval(timer);
  },[]);
  useEffect(() => {
    document.documentElement.dataset.studioTheme = settings.theme;
    const scale = settings.zoom / 100;
    document.documentElement.style.setProperty("--studio-zoom", `${scale}`);
    document.documentElement.style.setProperty("--studio-viewport-height", `${100 / scale}svh`);
    return () => {
      delete document.documentElement.dataset.studioTheme;
      document.documentElement.style.removeProperty("--studio-zoom");
      document.documentElement.style.removeProperty("--studio-viewport-height");
    };
  }, [settings.theme, settings.zoom]);

  useEffect(() => {
    if (settings.interfaceSound === "none") return;
    const handleClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest("button,[role='menuitem'],[role='option']")) playInterfaceSound(settings.interfaceSound);
    };
    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, [settings.interfaceSound]);

  useEffect(() => {
    if (!hasUnsavedChanges && !pending && local==="Enregistré localement") return;
    if(!loaded)return;
    const warn = (event: BeforeUnloadEvent) => { if(updateReady.current)return;event.preventDefault(); event.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsavedChanges,pending,local,loaded]);

  useEffect(() => {
    function hide(){
      if(loaded&&document.hidden&&!replacing.current&&!running.current){
        void persistWorkspace(projects,settings).catch(()=>setLocal("Échec de l’enregistrement"));
        void saveOpenWritingDocumentSessions().catch(()=>toast.error("Position non enregistrée."));
      }
    }
    document.addEventListener("visibilitychange",hide);
    return ()=>document.removeEventListener("visibilitychange",hide);
  }, [loaded,projects,settings]);

  const updateActiveProject = useCallback((mutate: (draft: StudioProject) => void) => {
    if (!activeProjectId) return;
    setProjects((current) => current.map((project) => {
      if (project.id !== activeProjectId) return project;
      const next = structuredClone(project);
      mutate(next);
      next.revision = project.revision + 1;
      next.updatedAt = new Date().toISOString();
      return next;
    }));
  }, [activeProjectId]);

  const updateSettings = useCallback((mutate: (draft: StudioSettings) => void) => {
    setSettings((current) => {
      const next = structuredClone(current);
      mutate(next);
      next.revision = current.revision + 1;
      return next;
    });
  }, []);

  const saveAll = useCallback(async () => {
    const projectRevisions = new Map(projects.map((project) => [project.id, project.revision]));
    const settingsRevision = settings.revision;
    try {
      const snapshots = await flushOpenWritingDocuments();
      const exported = projects.map(project => ({
        ...project,
        volumes: project.volumes.map(volume => {
          const snapshot = snapshots.get(volume.id);
          return snapshot ? { ...volume, ...snapshot } : volume;
        }),
      }));
      await downloadStudioBackup(exported, settings);
      await recordDownload();
      setProjects((current) => current.map((project) => ({
        ...project,
        savedRevision: Math.max(project.savedRevision, projectRevisions.get(project.id) ?? 0),
      })));
      setSettings((current) => ({
        ...current,
        savedRevision: Math.max(current.savedRevision, settingsRevision),
      }));
      toast.success("Téléchargement demandé. Vérifiez le fichier dans vos téléchargements.");
    } catch {
      toast.error("La sauvegarde globale n’a pas pu être créée.");
    }
  }, [projects, settings]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || isShortcutRecorderTarget(event.target)) return;
      if (matchesShortcut(event, settings.shortcuts.save)) {
        event.preventDefault();
        void saveAll();
      } else if (matchesShortcut(event, settings.shortcuts.focus) && projectOpen && activeProject && section === "writing") {
        event.preventDefault();
        setFocusMode((current) => !current);
      } else if (event.key === "Escape" && focusMode) {
        setFocusMode(false);
      }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [activeProject, projectOpen, focusMode, saveAll, section, settings.shortcuts.focus, settings.shortcuts.save]);

  async function startEmpty() {
    if (replacing.current) return;
    replacing.current = true;
    try {
      const current = await loadProjects();
      const preferences = await loadSettings();
      if (current.length || preferences.revision > 1) {
        if (!window.confirm("Un espace local existe. Le remplacer par un espace vide ? Un point de retour sera conservé. Exportez vos projets avant de poursuivre.")) return;
        await replaceLocalStudio({ projects: [], settings: createDefaultSettings(), media: [] });
      }
    } catch {
      toast.error("Impossible de vérifier l’espace local. Ouverture annulée.");
      return;
    } finally {
      replacing.current = false;
    }
    setProjects([]);
    setSettings(createDefaultSettings());
    setLoaded(true);
    setStartupOpen(false);
  }

  function restoreRecovery() {
    if (replacing.current) return;
    setProjects(recoveryProjects.current);
    setSettings(recoverySettings.current);
    setLoaded(true);
    setStartupOpen(false);
    toast.success("La copie locale de secours a été chargée.");
  }

  async function replace(data:StudioBackup,ids?:string[]){
    if(replacing.current||running.current)throw new Error("Sauvegarde en cours, réessayez.");
    if(!confirm((data.report?.join("\n")??"Récupération locale")+"\n"+(ids?"Ajouter la sélection ?":"Remplacer tout l’espace ?")+" Un point de retour sera conservé."))return;
    replacing.current=true;
    revision.current++;
    try{
      if(loaded){
        const current=await snapshot();
        await persistWorkspace(current.projects,current.settings);
        if(ids)data=await mergeProjects(current,data,ids);
      }
      await replaceLocalStudio(data);
      generation.current++;
      setLocal("Enregistré localement");
      selectedPageByProjectRef.current.clear();setTrail(initialTrail);previousKey.current="";
      setActiveProjectId(null);setProjectOpen(false);setFocusMode(false);setGlobalView("home");
      setProjects(data.projects);setSettings(data.settings);setLoaded(true);
      setStartupOpen(false);setManager(false);setBackupAvailable(true);
      toast.success("Espace chargé : "+data.projects.length+" projet(s).");
    }finally{replacing.current=false;}
  }
  async function leave(){
    if(running.current||replacing.current)throw new Error("Sauvegarde en cours.");
    const current=await snapshot();
    await persistWorkspace(current.projects,current.settings);
    recoveryProjects.current=current.projects;recoverySettings.current=current.settings;
    setActiveProjectId(null);setProjectOpen(false);setFocusMode(false);setGlobalView("home");
    setLoaded(false);setBackupAvailable(true);setManager(false);setStartupOpen(true);
  }
  async function exportOne(id?:string){
    const current=await snapshot();
    const list=current.projects.filter(p=>!id||p.id===id);
    await downloadStudioBackup(list,id?{...settings,backupFilename:list[0].name}:settings);
    await recordDownload();
  }

  const importBackup = useCallback(async (file: File | undefined | null,previous?:string) => {
    if (file === undefined || replacing.current) return;
    if (loaded && activeProjectId) {
      toast.error("Pour importer, sauvegardez puis rouvrez le Studio depuis l’écran de démarrage.");
      return;
    }
    replacing.current = true;
    try {
      const backup = file ? await readStudioBackup(file) : null;
      if(backup && !window.confirm(backup.report?.join("\n") || "Archive vérifiée. Continuer ?"))return;
      if (!window.confirm("Remplacer tout l’espace local ? Un seul point de retour sera conservé. Conservez aussi une copie .efs externe.")) return;
      if (loaded) await persistWorkspace(projects, settings);
      if (!backup) {
        await replaceLocalStudio(null,previous);
        setProjects(await loadProjects());
        setSettings(await loadSettings());
        setLoaded(true);
        setStartupOpen(false);
        return;
      }
      const restoredProjects = backup.projects.map((project) => ({ ...project, savedRevision: project.revision }));
      const restoredSettings = { ...backup.settings, savedRevision: backup.settings.revision };
      await replaceLocalStudio({ projects: restoredProjects, settings: restoredSettings, media: backup.media });
      selectedPageByProjectRef.current.clear();
      setProjects(restoredProjects);
      setSettings(restoredSettings);
      setActiveProjectId(null);
      setProjectOpen(false);
      setGlobalView("home");
      setLoaded(true);
      setStartupOpen(false);
      setBackupAvailable(true);
      toast.success(`Sauvegarde chargée : ${restoredProjects.length} projet${restoredProjects.length > 1 ? "s" : ""}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Chargement impossible.");
    } finally {
      replacing.current = false;
      if (importInputRef.current) importInputRef.current.value = "";
    }
  }, [activeProjectId, loaded, projects, settings]);

  useEffect(() => {
    const launchQueue = (window as typeof window & {
      launchQueue?: { setConsumer: (consumer: (params: { files: Array<{ getFile: () => Promise<File> }> }) => void) => void };
    }).launchQueue;
    if(access!=="granted"||!initialised)return;
    launchQueue?.setConsumer((params) => {
      const handle = params.files[0];
      if (handle) void handle.getFile().then(importBackup);
    });
  }, [importBackup,access,initialised]);

  async function openProject(project: StudioProject, destination: Section = "dashboard", characterId?: string) {
    const seq=++navToken.current;
    if (activeProjectId && activeProjectId !== project.id) {
      try {
        await Promise.all([flushOpenWritingDocuments(), saveOpenWritingDocumentSessions()]);
      } catch {
        toast.error("Changement annulé : un document n’a pas été enregistré.");
        return;
      }
    }
    if(seq!==navToken.current||replacing.current)return;
    setBoardId(null);setSearchTarget(null);
    setActiveProjectId(project.id);
    setProjectOpen(true);
    setSection(destination);
    setSelectedPageId(selectedPageByProjectRef.current.get(project.id) ?? firstPageId(project));
    setSelectedCharacterId(characterId ?? project.characters[0]?.id ?? null);
    setSelectedNoteId(project.notes[0]?.id ?? null);
  }

  function showGlobal(view: GlobalView) {
    navToken.current++;
    void saveOpenWritingDocumentSessions().catch(() => toast.error("Position non enregistrée."));
    setProjectOpen(false);
    setFocusMode(false);
    setGlobalView(view);
  }

  function selectWritingPage(pageId: string) {
    if (activeProjectId) selectedPageByProjectRef.current.set(activeProjectId, pageId);
    setSelectedPageId(pageId);setSearchTarget(null);
  }

  function changeProjectSection(nextSection: Section) {
    navToken.current++;
    if (section === "writing" && nextSection !== "writing") void saveOpenWritingDocumentSessions();
    if(nextSection==="boards"&&section==="boards")setBoardId(null);
    setSection(nextSection);
  }

  function createProject() {
    const project = createBlankProject(newProjectName, newProjectType);
    setProjects((current) => [project, ...current]);
    setNewProjectName("");
    setNewProjectType("manga");
    setCreateDialogOpen(false);
    openProject(project, "writing");
    toast.success("Nouveau projet créé.");
  }

  async function uploadMedia(files: File[], kind: StudioMedia["kind"]) {
    if (!activeProjectId || !files.length) return [];
    const optimizedFiles = kind === "font" ? files : await Promise.all(files.map(optimizeImage));
    const media = optimizedFiles.map((file) => ({
      id: createId("media"), projectId: activeProjectId, kind, name: file.name,
      mimeType: file.type || "application/octet-stream", createdAt: new Date().toISOString(), blob: file,
    }) satisfies StudioMedia);
    const cache=new Map<string,string>();
    if(activeProject&&kind!=="font"){
      for(const key of assets(activeProject)){
        const old=await loadMedia(key);
        if(old&&media.some(m=>m.blob.size===old.blob.size))cache.set(await hash(new Uint8Array(await old.blob.arrayBuffer())),key);
      }
    }
    const ids:string[]=[],fresh:StudioMedia[]=[];
    for(const item of media){
      const fingerprint=await hash(new Uint8Array(await item.blob.arrayBuffer()));
      const other=cache.get(fingerprint);
      if(!other){fresh.push(item);cache.set(fingerprint,item.id)}
      ids.push(other??item.id);
    }
    if(fresh.length)await persistMedia(fresh);
    return [...new Set(ids)];
  }

  async function removeUnshared(id:string){
    if(referencedIds(projects,settings).has(id))return;
    await deleteMedia(id);
  }

  async function customizeProjectCard(project: StudioProject, cardColor: string, bannerFile: File | null, removeBanner: boolean) {
    let bannerMediaId = removeBanner ? null : project.bannerMediaId;
    if (bannerFile) {
      const optimized = await optimizeImage(bannerFile);
      const mediaId = createId("media");
      await persistMedia({
        id: mediaId, projectId: project.id, kind: "project-banner", name: optimized.name,
        mimeType: optimized.type || "image/webp", createdAt: new Date().toISOString(), blob: optimized,
      });
      bannerMediaId = mediaId;
    }
    if ((removeBanner || bannerFile) && project.bannerMediaId) await removeUnshared(project.bannerMediaId).catch(() => undefined);
    setProjects((current) => current.map((item) => item.id === project.id ? {
      ...item, cardColor, bannerMediaId, revision: item.revision + 1, updatedAt: new Date().toISOString(),
    } : item));
    toast.success("Carte du projet personnalisée.");
  }

  async function uploadFont(file: File) {
    const mediaId = createId("media");
    await persistMedia({
      id: mediaId, projectId: "__studio__", kind: "font", name: file.name,
      mimeType: file.type || "application/octet-stream", createdAt: new Date().toISOString(), blob: file,
    });
    updateSettings((draft) => { draft.customFonts.push({
      id: createId("font"), name: file.name.replace(/\.(ttf|otf|woff2?|eot)$/i, ""),
      family: `EFCustom-${mediaId.replace(/[^a-zA-Z0-9]/g, "")}`, mediaId, enabled: true,
    }); });
    toast.success("Police ajoutée au Studio.");
  }

  async function removeFont(fontId: string) {
    const font = settings.customFonts.find((item) => item.id === fontId);
    if (!font) return;
    await deleteMedia(font.mediaId).catch(() => undefined);
    updateSettings((draft) => { draft.customFonts = draft.customFonts.filter((item) => item.id !== fontId); });
    toast.success("Police supprimée.");
  }

  async function confirmDeleteProject() {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.id === activeProjectId) await flushOpenWritingDocuments();
      const resources=await collectBackup(projects,settings);
      const retained=referencedIds(projects.filter(p=>p.id!==deleteTarget.id),settings);
      if(resources.media.some(m=>m.projectId===deleteTarget.id&&retained.has(m.id)))throw new Error("Ressource partagée avec un autre projet.");
      await makePoint(false);
      await deleteStoredProject(deleteTarget.id);
    } catch(e) {
      toast.error(e instanceof Error?e.message:"Suppression annulée : erreur de stockage local.");
      return;
    }
    setProjects((current) => current.filter((project) => project.id !== deleteTarget.id));
    updateSettings(() => undefined);
    if (activeProjectId === deleteTarget.id) {
      setActiveProjectId(null);
      selectedPageByProjectRef.current.delete(deleteTarget.id);
      showGlobal("home");
    }
    toast.success(`${deleteTarget.name} a été supprimé de cet appareil.`);
    setDeleteTarget(null);
  }

  function openGlobalCharacter(project: StudioProject, character: StudioCharacter) {
    void openProject(project, "characters", character.id);
  }

  function setCharacterImageLink(projectId: string, characterId: string, mediaId: string, linked: boolean) {
    setProjects((current) => current.map((project) => {
      if (project.id !== projectId) return project;
      const next = structuredClone(project);
      const character = next.characters.find((candidate) => candidate.id === characterId);
      if (!character) return project;
      if (linked) {
        if (!character.imageIds.includes(mediaId)) character.imageIds.push(mediaId);
        character.thumbnailImageId ??= mediaId;
      } else {
        character.imageIds = character.imageIds.filter((id) => id !== mediaId);
        if (character.thumbnailImageId === mediaId) character.thumbnailImageId = character.imageIds[0] ?? null;
      }
      next.revision = project.revision + 1;
      next.updatedAt = new Date().toISOString();
      return next;
    }));
    toast.success(linked ? "Image ajoutée à la galerie du personnage." : "Image retirée de la galerie du personnage.");
  }

  if(access==="locked")return <main className="p-10">Écriture bloquée : fermez les autres onglets Studio puis rechargez cette page dans un navigateur compatible Web Locks (HTTPS ou localhost).</main>;
  if(!initialised)return <LoadingView/>;
  return (
    <SidebarProvider defaultOpen>
      <div className={`studio-shell theme-${settings.theme} flex min-h-svh w-full bg-[#0c0b0f] text-[#eeeaf2]`}>
        <StudioSidebarV3
          activeProject={projectOpen ? activeProject : null} globalView={globalView} section={section}
          recentProjects={[...projects].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).slice(0,4)} dirty={hasUnsavedChanges}
          onGlobal={showGlobal} onOpenProject={openProject} onSectionChange={changeProjectSection}
          onCreate={() => setCreateDialogOpen(true)} onSave={() => void saveAll()}
        />
        <SidebarInset className="min-w-0 bg-transparent">
          <StudioTopbarV3 onApp={()=>setAppPanel(true)} status={(pending?"Modifications non enregistrées":local)+(hasPoints?" · secours disponible":"")} onManager={()=>setManager(true)} activeProject={projectOpen ? activeProject : null} globalView={globalView} section={section} dirty={hasUnsavedChanges} extension={settings.backupExtension} onHome={() => showGlobal("home")} onSave={() => void saveAll()} />
          {loaded&&<Navigator projects={projects} all={all} current={current} trail={trail} go={(p,i,t)=>void go(p,i,t)} focus={focusMode} close={key=>closeTab(key)}
            toggle={key=>setTrail(t=>({...t,favorites:t.favorites.includes(key)?t.favorites.filter(k=>k!==key):[key,...t.favorites]}))}
            action={key=>{if(key==="create")setCreateDialogOpen(true);else if(key==="save")setManager(true);else if(key==="app")setAppPanel(true);else setSettingsDialogOpen(true);}}/>}
          {!loaded ? <LoadingView /> : <>
            {activeProject && <StudioLinks.Provider value={{p:activeProject,projects,update:updateActiveProject,upload:files=>uploadMedia(files,"board-image"),
              transfer:(id,target)=>{
                const source=activeProject.characters.find(c=>c.id===id);if(!source)return;
                const newId=createId("character");
                setProjects(old=>old.map(project=>{
                  if(project.id!==target)return project;
                  const d=structuredClone(project);
                  d.characters.push({...structuredClone(source),id:newId,relations:[]});
                  universe(d).cards[newId]=structuredClone(activeProject.universe?.cards[id]??{});
                  d.revision++;d.updatedAt=new Date().toISOString();return d
                }));toast.success("Copie créée avec ses images, sans les liens propres au projet d’origine.")
              },
              open:item=>{
                if(!item.section)return;
                const dest=all.find(v=>v.project===activeProject.id&&v.section===item.section&&v.item===(item.item??item.id));
                if(dest)void go(dest);
                else {setSection(item.section);if(item.section==="characters")setSelectedCharacterId(item.id);if(item.section==="notes")setSelectedNoteId(item.id)}
                if(item.type==="Événement"){
                  const event=activeProject.boards.find(b=>b.id===item.item)?.timeline?.events.find(e=>e.id===item.id);
                  setTimeout(()=>window.dispatchEvent(new CustomEvent("cu-event",{detail:{id:item.id,board:item.item,date:event?.start}})),120)
                }
                if(item.type==="Chapitre"){
                  const chapter=activeProject.volumes.find(v=>v.id===item.item)?.chapters.find(c=>c.id===item.id);
                  if(chapter?.pages[0])selectWritingPage(chapter.pages[0].id)
                }
              }}}><ProjectWorkspace
              key={activeProject.id}
              boardId={boardId} onBoard={setBoardId} searchTarget={searchTarget}
              project={activeProject} section={section} selectedPageId={selectedPageId}
              selectedCharacterId={selectedCharacterId} selectedNoteId={selectedNoteId}
              onSelectPage={selectWritingPage} onSelectCharacter={setSelectedCharacterId}
              onOpenCharacter={(id) => { setSelectedCharacterId(id); setSection("characters"); }}
              onSelectNote={setSelectedNoteId} updateProject={updateActiveProject}
              uploadMedia={uploadMedia} removeMedia={removeUnshared}
              onDeleteProject={() => setDeleteTarget(activeProject)} settings={settings}
              updateSettings={updateSettings} focusMode={focusMode}
              onToggleFocus={() => setFocusMode((current) => !current)}
              onOpenSettings={() => setSettingsDialogOpen(true)}
              visible={projectOpen}
            /></StudioLinks.Provider>}
            {!projectOpen && (globalView === "library" ? (
            <GlobalLibrary projects={projects} onOpenCharacter={openGlobalCharacter} />
          ) : globalView === "media" ? (
            <MediaGallery projects={projects} onOpenProject={(project) => openProject(project)} onOpenCharacter={(project, characterId) => { void openProject(project, "characters", characterId); }} onLinkCharacterImage={setCharacterImageLink} />
          ) : globalView === "settings" ? (
            <SettingsView settings={settings} updateSettings={updateSettings} onUploadFont={uploadFont} onRemoveFont={removeFont} onOpenLegal={() => showGlobal("legal")} />
          ) : globalView === "legal" ? (
            <LegalInformation />
          ) : (
            <HomeView onWrite={p=>void openProject(p,"writing")} projects={projects} onCreate={() => setCreateDialogOpen(true)} onImport={() => setManager(true)} onOpen={openProject} onDelete={setDeleteTarget} onLibrary={() => showGlobal("library")} onCustomize={customizeProjectCard} />
          ))}
          </>}
        </SidebarInset>
      </div>

      <input ref={importInputRef} className="hidden" type="file" accept=".efs,.zip,.efstudio.zip,application/zip,application/vnd.enfer-fatal-studio" onChange={(event) => void importBackup(event.target.files?.[0])} />

      <AppPanel open={appPanel} show={setAppPanel} secure={async()=>{
        if(!loaded||running.current||replacing.current)throw Error("Ouvrez votre espace et attendez la fin de la sauvegarde.");
        running.current=true;
        try{
          await saveOpenWritingDocumentSessions();
          const data=await snapshot();
          await persistWorkspace(data.projects,data.settings);
          await checkpoint(data,"Avant mise à jour");
          updateReady.current=true;window.setTimeout(()=>{updateReady.current=false;},6500);
        }finally{running.current=false;}
      }}/>
      <Dialog open={settingsDialogOpen} onOpenChange={setSettingsDialogOpen}>
        <DialogContent className="h-[min(92svh,900px)] max-w-[min(96vw,1200px)] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden border-white/10 bg-[#17151d] p-0 text-[#eeeaf2] sm:max-w-6xl">
          <DialogHeader className="sr-only"><DialogTitle>Paramètres du Studio</DialogTitle><DialogDescription>Modifier les préférences sans quitter l’espace d’écriture.</DialogDescription></DialogHeader>
          <SettingsView
            settings={settings}
            updateSettings={updateSettings}
            onUploadFont={uploadFont}
            onRemoveFont={removeFont}
            onOpenLegal={() => { setSettingsDialogOpen(false); showGlobal("legal"); }}
          />
        </DialogContent>
      </Dialog>

      {manager&&<RecoveryPanel prepareShare={async()=>{
        const data=await snapshot();
        const file=await createStudioBackup(data.projects,data.settings,"efs");
        return new File([file.blob],file.filename,{type:"application/octet-stream"});
      }} loaded={loaded} projects={projects} onClose={()=>{setManager(false);void recoveryStatus().then(s=>setHasPoints(s.points.length>0));}} onPoint={()=>makePoint(false)} onReplace={replace} onLeave={leave} onExport={exportOne}/>}
      <Dialog open={startupOpen&&!manager&&!appPanel}>
        <DialogContent className="border-white/10 bg-[#17151d] text-[#eeeaf2]" onPointerDownOutside={(event) => event.preventDefault()} onEscapeKeyDown={(event) => event.preventDefault()}>
          <DialogHeader><div className="mb-2 grid size-12 place-items-center rounded-2xl bg-[#ef4f5f]/12 text-[#ef6977]"><FileArchive className="size-6" /></div><DialogTitle>Ouvrir Enfer Fatal Studio</DialogTitle><DialogDescription className="text-[#9c96a5]">Choisissez les données à charger pour cette session.</DialogDescription></DialogHeader>
          <div className="grid gap-3 py-2">
            <Button className="h-auto justify-start gap-4 bg-[#ef4f5f] p-4 text-left text-white hover:bg-[#ff6675]" onClick={() => importInputRef.current?.click()}><Import className="size-5" /><span><span className="block font-semibold">Charger une sauvegarde du PC</span><span className="mt-1 block text-xs font-normal text-white/75">Fichier .efs, .zip ou ancienne archive .efstudio.zip</span></span></Button>
            <Button variant="outline" className="h-auto justify-start gap-4 border-white/10 bg-white/3 p-4 text-left" disabled={!backupAvailable} onClick={restoreRecovery}><HardDrive className="size-5" /><span><span className="block font-semibold">Charger la sauvegarde de secours</span><span className="mt-1 block text-xs font-normal text-[#8f8996]">{backupAvailable ? "Récupérer la dernière copie locale automatique" : "Aucune copie locale disponible"}</span></span></Button>
            <Button variant="outline" onClick={()=>setAppPanel(true)}>Installation et accès hors ligne</Button>
            <Button variant="outline" onClick={()=>setManager(true)}>Gérer les sauvegardes</Button>
            <Button variant="outline" onClick={() => void importBackup(null)}>Annuler le dernier remplacement local</Button>
            <Button variant="outline" onClick={()=>void importBackup(null,"before-creative")}>Restaurer la copie avant Creative Universe</Button>
            <Button variant="ghost" className="h-auto justify-start gap-4 p-4 text-left" onClick={startEmpty}><Plus className="size-5" /><span><span className="block font-semibold">Ne charger aucune donnée</span><span className="mt-1 block text-xs font-normal text-[#77717f]">Commencer cette session avec un espace vide</span></span></Button>
          </div>
          <button type="button" className="mx-auto text-xs text-[#8f8996] underline decoration-white/15 underline-offset-4 hover:text-white" onClick={() => setStartupLegalOpen(true)}>
            Informations légales et confidentialité
          </button>
        </DialogContent>
      </Dialog>

      <Dialog open={startupLegalOpen} onOpenChange={setStartupLegalOpen}>
        <DialogContent className="max-w-5xl border-white/10 bg-[#17151d] text-[#eeeaf2] sm:max-w-5xl">
          <DialogHeader className="sr-only"><DialogTitle>Informations légales</DialogTitle><DialogDescription>Mentions légales, confidentialité et conditions d’utilisation.</DialogDescription></DialogHeader>
          <LegalInformation compact />
        </DialogContent>
      </Dialog>

      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent className="border-white/10 bg-[#17151d] text-[#eeeaf2]"><DialogHeader><DialogTitle>Nouveau projet</DialogTitle><DialogDescription className="text-[#9c96a5]">Choisissez un type par défaut. Chaque page pourra ensuite utiliser un autre type.</DialogDescription></DialogHeader><div className="grid gap-4"><label className="grid gap-2 text-xs font-medium text-[#aaa4b4]">Nom du projet<Input autoFocus value={newProjectName} placeholder="Mon nouveau projet" className="border-white/10 bg-white/4" onChange={(event) => setNewProjectName(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") createProject(); }} /></label><label className="grid gap-2 text-xs font-medium text-[#aaa4b4]">Type de projet<Select value={newProjectType} onValueChange={(value: ProjectType) => setNewProjectType(value)}><SelectTrigger className="w-full border-white/10 bg-white/4"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(PROJECT_TYPE_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></label></div><DialogFooter><DialogClose asChild><Button variant="ghost">Annuler</Button></DialogClose><Button className="bg-[#ef4f5f] text-white" onClick={createProject}><Plus /> Créer le projet</Button></DialogFooter></DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}><AlertDialogContent className="border-white/10 bg-[#17151d] text-[#eeeaf2]"><AlertDialogHeader><AlertDialogTitle>Supprimer ce projet de l’appareil ?</AlertDialogTitle><AlertDialogDescription className="text-[#9c96a5]">« {deleteTarget?.name} », ses images et sa copie locale seront supprimés. Un fichier de sauvegarde déjà téléchargé restera intact.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel className="border-white/10 bg-transparent">Annuler</AlertDialogCancel><AlertDialogAction variant="destructive" onClick={() => void confirmDeleteProject()}>Supprimer définitivement</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
      <Toaster theme={settings.theme === "light" ? "light" : "dark"} position="bottom-right" richColors />
    </SidebarProvider>
  );
}

function StudioSidebarV3({
  activeProject, globalView, section, recentProjects, dirty, onGlobal, onOpenProject,
  onSectionChange, onCreate, onSave,
}: {
  activeProject: StudioProject | null;
  globalView: GlobalView;
  section: Section;
  recentProjects: StudioProject[];
  dirty: boolean;
  onGlobal: (view: GlobalView) => void;
  onOpenProject: (project: StudioProject) => void;
  onSectionChange: (section: Section) => void;
  onCreate: () => void;
  onSave: () => void;
}) {
  const globalItems = [
    { id: "home" as const, label: "Accueil", icon: Home },
    { id: "library" as const, label: "Bibliothèque", icon: Library },
    { id: "media" as const, label: "Visionneuse", icon: Images },
    { id: "settings" as const, label: "Paramètres", icon: Settings },
  ];
  return <Sidebar collapsible="icon" className="border-r border-white/7 bg-[#111015]"><SidebarHeader className="px-3 py-4"><button className="flex items-center gap-3 rounded-xl p-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-[#ef4f5f]" onClick={() => onGlobal("home")}><img src="./icon-192.png" alt=""className="size-9 shrink-0 rounded-xl object-cover"/><span className="min-w-0 group-data-[collapsible=icon]:hidden"><span className="block truncate text-sm font-bold">Enfer Fatal Studio</span><span className="block text-[11px] text-[#77717f]">Studio local · 0.6.1</span></span></button></SidebarHeader><SidebarSeparator className="bg-white/7" /><SidebarContent><SidebarGroup><SidebarGroupLabel>Studio</SidebarGroupLabel><SidebarMenu>{globalItems.map((item) => { const Icon = item.icon; return <SidebarMenuItem key={item.id}><SidebarMenuButton tooltip={item.label} isActive={!activeProject && globalView === item.id} onClick={() => onGlobal(item.id)}><Icon /><span>{item.label}</span></SidebarMenuButton></SidebarMenuItem>; })}<SidebarMenuItem><SidebarMenuButton tooltip="Nouveau projet" onClick={onCreate}><Plus /><span>Nouveau projet</span></SidebarMenuButton></SidebarMenuItem></SidebarMenu></SidebarGroup>{activeProject ? <SidebarGroup><SidebarGroupLabel className="uppercase tracking-[.12em]">{activeProject.name}</SidebarGroupLabel><SidebarGroupContent><SidebarMenu>{sectionItems.map((item) => { const Icon = item.icon; return <SidebarMenuItem key={item.id}><SidebarMenuButton tooltip={item.label} isActive={section === item.id} onClick={() => onSectionChange(item.id)}><Icon /><span>{item.label}</span></SidebarMenuButton></SidebarMenuItem>; })}</SidebarMenu></SidebarGroupContent></SidebarGroup> : <SidebarGroup><SidebarGroupLabel className="uppercase tracking-[.12em]">Récents</SidebarGroupLabel><SidebarGroupContent><SidebarMenu>{recentProjects.map((project) => <SidebarMenuItem key={project.id}><SidebarMenuButton tooltip={project.name} onClick={() => onOpenProject(project)}><FileText /><span>{project.name}</span></SidebarMenuButton></SidebarMenuItem>)}</SidebarMenu></SidebarGroupContent></SidebarGroup>}</SidebarContent><SidebarFooter><SidebarMenu><SidebarMenuItem><SidebarMenuButton tooltip="Informations légales" isActive={!activeProject && globalView === "legal"} onClick={() => onGlobal("legal")}><Scale /><span>Informations légales</span></SidebarMenuButton></SidebarMenuItem></SidebarMenu><button className={`flex items-center gap-2 rounded-lg p-2 text-xs group-data-[collapsible=icon]:justify-center ${dirty ? "bg-[#e6b35f]/8 text-[#e6b35f]" : "bg-[#58c68a]/8 text-[#7fc99c]"}`} onClick={onSave}><Save className="size-4" /><span className="group-data-[collapsible=icon]:hidden">{dirty ? "Sauvegarder les projets" : "Exporter les projets"}</span></button></SidebarFooter><SidebarRail /></Sidebar>;
}

function StudioTopbarV3({ onApp,status,onManager,activeProject, globalView, section, dirty, extension, onHome, onSave }: { onApp:()=>void;status:string; onManager:()=>void; activeProject: StudioProject | null; globalView: GlobalView; section: Section; dirty: boolean; extension: "efs" | "zip"; onHome: () => void; onSave: () => void }) {
  const sectionName = sectionItems.find((item) => item.id === section)?.label;
  const globalLabel = { home: "Accueil", library: "Personnages", media: "Visionneuse", settings: "Paramètres", legal: "Informations légales" }[globalView];
  return <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-3 border-b border-white/7 bg-[#0c0b0f]/92 px-4 backdrop-blur-xl sm:px-6"><SidebarTrigger className="text-[#aaa4b4]" /><div className="flex min-w-0 items-center gap-2 text-sm"><button className="text-[#77717f] hover:text-white" onClick={onHome}>Studio</button><ChevronRight className="size-4 text-[#4e4953]" />{activeProject ? <><span className="max-w-40 truncate font-medium text-[#dcd7e3]">{activeProject.name}</span><ChevronRight className="hidden size-4 text-[#4e4953] sm:block" /><span className="hidden text-[#77717f] sm:block">{sectionName}</span></> : <span className="text-[#dcd7e3]">{globalLabel}</span>}</div><div className="ml-auto flex items-center gap-3"><span className={`hidden items-center gap-2 text-xs sm:flex ${dirty ? "text-[#e6b35f]" : "text-[#7fc99c]"}`}><span className={`size-1.5 rounded-full ${dirty ? "bg-[#e6b35f]" : "bg-[#58c68a]"}`} />{status}</span><Button size="sm" variant="ghost" onClick={onApp} aria-label="Application et mises à jour">PWA</Button><Button size="sm" variant="ghost" aria-label="Gérer les sauvegardes" onClick={onManager}><HardDrive/><span className="hidden lg:inline">Sauvegardes</span></Button><Button size="sm" className="bg-[#ef4f5f] text-white hover:bg-[#ff6675]" onClick={onSave}><Save /><span className="hidden sm:inline">Sauvegarder .{extension}</span></Button></div></header>;
}

function migrateLegacyFonts(projects: StudioProject[], settings: StudioSettings) {
  const known = new Set(settings.customFonts.map((font) => font.mediaId));
  const fonts = projects.flatMap((project) => project.customFonts).filter((font) => {
    if (known.has(font.mediaId)) return false;
    known.add(font.mediaId);
    return true;
  });
  return fonts.length ? { ...settings, customFonts: [...settings.customFonts, ...fonts] } : settings;
}
