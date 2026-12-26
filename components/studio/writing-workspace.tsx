"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,Columns2,PanelLeft,BookOpen, ChevronDown, ChevronRight, FileText, Focus, ListTree, LoaderCircle,
  Minimize2, MoreHorizontal, Pencil, Plus, Settings2, Trash2,
} from "lucide-react";
import { toast } from "sonner";

import type {WritingDocumentSnapshot} from "@/lib/document-engine";
import {engine} from "./document-adapter";
import { WritingDocumentControls } from "@/components/studio/writing-document-controls";
import { WritingExportButton } from "@/components/studio/writing-export-button";
import { WritingImportButton } from "@/components/studio/writing-import-button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { deleteMedia, deleteWritingSession } from "@/lib/studio-db";

import { writingDocumentMediaId } from "@/lib/writing-document-id";
import {
  MAX_CACHED_WRITING_VOLUMES, removeWritingSession, touchWritingSession,
} from "@/lib/writing-session-cache";
import {
  createEmptyPage, createEmptyVolume, createId, getVolumePages,
  stripHtml, type StudioProject, type StudioSettings,
  type StudioVolume, type WritingCounterKey, type PageFormat, type WritingDrawingStroke,
  type WritingLanguage,
} from "@/lib/studio";
import type { ImportedWritingDocument } from "@/lib/writing-import";

type OutlineEntry = { headingIndex: number; level: number; label: string };
type CachedVolumeSession = {
  volumeId: string;
  blob: Blob | null;
  error: string;
  loading: boolean;
};

const counterLabels: Record<WritingCounterKey, string> = {
  words: "Mots",
  paragraphs: "Paragraphes",
  pages: "Pages",
  characters: "Caractères sans espaces",
  symbols: "Symboles avec espaces",
};

const normalWorkspaceHeight = "calc(var(--studio-viewport-height, 100svh) - var(--xp-bars))";

function firstPageId(volume?: StudioVolume | null) {
  return volume ? getVolumePages(volume)[0]?.id ?? null : null;
}

function volumeForPage(project: StudioProject, pageId: string | null) {
  return project.volumes.find((volume) => getVolumePages(volume).some((page) => page.id === pageId)) ?? null;
}

export function WritingWorkspace({
  searchTarget,
  project, selectedPageId, onSelectPage, updateProject, settings, updateSettings,
  focusMode, onToggleFocus, onOpenSettings, active = true,
}: {
  project: StudioProject;
  selectedPageId: string | null;
  onSelectPage: (id: string) => void;
  updateProject: (mutate: (draft: StudioProject) => void) => void;
  settings: StudioSettings;
  updateSettings: (mutate: (draft: StudioSettings) => void) => void;
  focusMode: boolean;
  onToggleFocus: () => void;
  onOpenSettings: () => void;
  active?: boolean;
  searchTarget:{volumeId:string;text:string;token:number}|null;
}) {
  const activeVolume = volumeForPage(project, selectedPageId) ?? project.volumes[0] ?? null;
  const [comparison,setComparison]=useState("");
  const [plan,setPlan]=useState(true);
  const [panel,setPanel]=useState<"studio"|"document"|null>(null);
  const [tools,setTools]=useState(false);
  const [marks,setMarks]=useState<{label:string;volume:string;target:unknown}[]>(()=>{
    try{const data=JSON.parse(localStorage.getItem("efs:marks:"+project.id)??"[]");return Array.isArray(data)?data:[];}catch{return [];}
  });
  const reference=project.volumes.find(v=>v.id===comparison&&v.id!==activeVolume?.id);
  function storeMarks(next:typeof marks){
    try{localStorage.setItem("efs:marks:"+project.id,JSON.stringify(next));setMarks(next);}catch{toast.error("Signet non enregistré.");}
  }
  function mark(){
    if(!activeVolume)return;
    const target=engine.session(activeVolume.id)?.bookmark();
    if(!target){toast.error("Placez d’abord le curseur dans le texte.");return;}
    const label=prompt("Nom du signet","Repère "+(marks.length+1))?.trim();
    if(label)storeMarks([...marks,{target,label,volume:activeVolume.id}]);
  }
  const [volumeSessions, setVolumeSessions] = useState<CachedVolumeSession[]>([]);
  const volumeSessionsRef = useRef<CachedVolumeSession[]>([]);
  const sessionQueueRef = useRef(Promise.resolve());
  const [collapsedVolumes, setCollapsedVolumes] = useState<Set<string>>(new Set());
  const [navigationTarget, setNavigationTarget] = useState<{ volumeId: string; text: string; token: number } | null>(null);
  useEffect(()=>{if(searchTarget)queueMicrotask(()=>setNavigationTarget(searchTarget));},[searchTarget]);
  const [renameVolumeId, setRenameVolumeId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [deleteVolumeId, setDeleteVolumeId] = useState<string | null>(null);
  const [deleteVolumeConfirm, setDeleteVolumeConfirm] = useState("");
  const [commentsVisible, setCommentsVisible] = useState(false);
  const [drawingEnabled, setDrawingEnabled] = useState(false);
  const [drawingColor, setDrawingColor] = useState("#ef4f5f");
  const [drawingSize, setDrawingSize] = useState(4);

  const commitSessions = useCallback((next: CachedVolumeSession[]) => {
    volumeSessionsRef.current = next;
    setVolumeSessions(next);
  }, []);

  const loadVolumeSession = useCallback((volumeId: string, retry = false) => {
    sessionQueueRef.current = sessionQueueRef.current.then(async () => {
      const volume = project.volumes.find((candidate) => candidate.id === volumeId);
      if (!volume) return;
      const existing = volumeSessionsRef.current.find((session) => session.volumeId === volumeId);
      if (existing && !retry) {
        if (volumeSessionsRef.current.at(-1) !== existing) commitSessions(touchWritingSession(volumeSessionsRef.current, existing).sessions);
        return;
      }

      if (!existing && volumeSessionsRef.current.length >= MAX_CACHED_WRITING_VOLUMES) {
        const evicted = volumeSessionsRef.current[0];
        const editor = engine.session(evicted.volumeId);
        try {
          await editor?.flush();
          await editor?.saveSessionState();
        } catch {
          toast.error("Changement annulé : le volume non enregistré reste ouvert.");
          const previous = firstPageId(project.volumes.find((item) => item.id === evicted.volumeId));
          if (previous) onSelectPage(previous);
          return;
        }
        commitSessions(removeWritingSession(volumeSessionsRef.current, evicted.volumeId));
      }

      const pending: CachedVolumeSession = { volumeId, blob: null, error: "", loading: true };
      commitSessions(touchWritingSession(volumeSessionsRef.current, pending).sessions);
      try {
        const styledBlob=await engine.open(project,volumeId);
        const current = volumeSessionsRef.current.find((session) => session.volumeId === volumeId);
        if (!current) return;
        commitSessions(volumeSessionsRef.current.map((session) => session.volumeId === volumeId
          ? { ...session, blob: styledBlob, error: "", loading: false }
          : session));
      } catch (error) {
        const message = error instanceof Error ? error.message : "Le manuscrit ne peut pas être ouvert.";
        const current = volumeSessionsRef.current.find((session) => session.volumeId === volumeId);
        if (current) commitSessions(volumeSessionsRef.current.map((session) => session.volumeId === volumeId
          ? { ...session, blob: null, error: message, loading: false }
          : session));
        toast.error(message);
      }
    });
  }, [commitSessions, project, onSelectPage]);

  useEffect(() => {
    if (!active || !activeVolume) return;
    loadVolumeSession(activeVolume.id);
  }, [active, activeVolume, loadVolumeSession]);

  const documentStats = useMemo(
    () => activeVolume ? engine.stats(activeVolume) : emptyStats(),
    [activeVolume],
  );
  const outlines = useMemo(
    () => new Map(project.volumes.map((volume) => [volume.id, extractOutline(volume)])),
    [project.volumes],
  );

  function selectVolume(volumeId: string) {
    const volume = project.volumes.find((candidate) => candidate.id === volumeId);
    if (!volume) return;
    if (activeVolume && activeVolume.id !== volumeId) {
      void engine.session(activeVolume.id)?.saveSessionState();
    }
    const pageId = firstPageId(volume);
    if (pageId) onSelectPage(pageId);
    else {
      const page = createEmptyPage();
      updateProject((draft) => {
        const target = draft.volumes.find((candidate) => candidate.id === volumeId);
        if (!target) return;
        if (target.chapters[0]) target.chapters[0].pages.push(page);
        else target.chapters.push({ id: createId("chapter"), title: "Contenu", pages: [page] });
      });
      onSelectPage(page.id);
    }
  }

  function addVolume() {
    const volume = createEmptyVolume(project.volumes.length + 1, undefined, project.defaultPageFormat);
    updateProject((draft) => draft.volumes.push(volume));
    onSelectPage(firstPageId(volume)!);
  }

  async function importWriting(document: ImportedWritingDocument) {
    const volume = createEmptyVolume(project.volumes.length + 1, document.title);
    volume.pageFormat = document.pageFormat === "free" ? "a4" : document.pageFormat;
    volume.chapters[0].pages = document.pages.map((content, index) => ({
      ...createEmptyPage(index + 1),
      content,
      formatOverride: document.pageFormat,
    }));
    if (document.nativeDocx) {
      const metadata=await engine.inspect(document.nativeDocx);
      volume.documentText=metadata.text;
      volume.documentOutline=metadata.outline;
      await engine.save(project.id, volume.id, volume.title, document.nativeDocx);
      volume.documentEngine = "superdoc";
      volume.documentPageCount = Math.max(1, document.pages.length);
    } else {
      volume.documentEngine = "legacy-html";
    }
    updateProject((draft) => draft.volumes.push(volume));
    onSelectPage(firstPageId(volume)!);
  }

  function openRenameVolume(volume: StudioVolume) {
    setRenameVolumeId(volume.id);
    setRenameDraft(volume.title);
  }

  function confirmRenameVolume() {
    const name = renameDraft.trim();
    if (!renameVolumeId || !name) return;
    updateProject((draft) => {
      const volume = draft.volumes.find((candidate) => candidate.id === renameVolumeId);
      if (volume) volume.title = name;
    });
    setRenameVolumeId(null);
  }

  async function confirmDeleteVolume() {
    const volume = project.volumes.find((candidate) => candidate.id === deleteVolumeId);
    if (!volume || deleteVolumeConfirm !== volume.title) return;
    if(project.volumes.length<=1){toast.error("Conservez au moins un volume.");return;}
    try { await engine.session(volume.id)?.flush(); }
    catch {toast.error("Suppression annulée : échec de l’enregistrement.");return;}
    const index = project.volumes.findIndex((candidate) => candidate.id === volume.id);
    const nextVolume = project.volumes[index + 1] ?? project.volumes[index - 1];
    void deleteMedia(writingDocumentMediaId(volume.id)).catch(() => undefined);
    void deleteWritingSession(project.id, volume.id).catch(() => undefined);
    commitSessions(removeWritingSession(volumeSessionsRef.current, volume.id));
    updateProject((draft) => { draft.volumes = draft.volumes.filter((candidate) => candidate.id !== volume.id); });
    const nextPageId = firstPageId(nextVolume);
    if (nextPageId) onSelectPage(nextPageId);
    setDeleteVolumeId(null);
    setDeleteVolumeConfirm("");
  }

  function applySnapshot(volumeId: string, snapshot: WritingDocumentSnapshot) {
    updateProject((draft) => {
      const volume = draft.volumes.find((candidate) => candidate.id === volumeId);
      if (!volume) return;
      volume.documentEngine = "superdoc";
      volume.documentText = snapshot.text;
      volume.documentHtml = snapshot.html;
      volume.documentPageCount = snapshot.pageCount;
      volume.documentOutline = snapshot.outline;
    });
  }

  function updateVolumeStatus(status: StudioVolume["status"]) {
    if (!activeVolume) return;
    updateProject((draft) => {
      const volume = draft.volumes.find((candidate) => candidate.id === activeVolume.id);
      if (volume) volume.status = status;
    });
  }

  function insertIntoDocument(text: string) {
    if (!activeVolume) return false;
    return engine.session(activeVolume.id)?.insertText(text) ?? false;
  }

  async function applyVolumeFooter(
    type: StudioVolume["footerType"],
    text: string,
    format: StudioVolume["footerFormat"],
  ) {
    if (!activeVolume) throw new Error("Aucun volume n’est ouvert.");
    const activeDocument = engine.session(activeVolume.id);
    if (!activeDocument) throw new Error("Attendez que le document soit complètement ouvert.");
    await activeDocument.applyFooter(type, text, format);
    updateProject((draft) => {
      const volume = draft.volumes.find((candidate) => candidate.id === activeVolume.id);
      if (!volume) return;
      volume.footerType = type;
      volume.footerText = text;
      volume.footerFormat = format;
    });
  }

  async function applyVolumePageFormat(format: PageFormat) {
    if (!activeVolume) throw new Error("Aucun volume n’est ouvert.");
    const activeDocument = engine.session(activeVolume.id);
    if (!activeDocument) throw new Error("Attendez que le document soit complètement ouvert.");
    await activeDocument.applyPageFormat(format);
    updateProject((draft) => {
      const volume = draft.volumes.find((candidate) => candidate.id === activeVolume.id);
      if (!volume) return;
      volume.pageFormat = format;
      volume.chapters.forEach((chapter) => chapter.pages.forEach((page) => { page.formatOverride = format; }));
    });
  }

  async function applyVolumeLanguage(language: WritingLanguage, scope: "document" | "selection") {
    if (!activeVolume) throw new Error("Aucun volume n’est ouvert.");
    const activeDocument = engine.session(activeVolume.id);
    if (!activeDocument) throw new Error("Attendez que le document soit complètement ouvert.");
    await activeDocument.applyLanguage(language, scope);
    if (scope === "document") {
      updateProject((draft) => {
        const volume = draft.volumes.find((candidate) => candidate.id === activeVolume.id);
        if (volume) volume.documentLanguage = language;
      });
    }
  }

  function updateVolumeSpellcheck(enabled: boolean) {
    if (!activeVolume) return;
    updateProject((draft) => {
      const volume = draft.volumes.find((candidate) => candidate.id === activeVolume.id);
      if (volume) volume.spellcheckEnabled = enabled;
    });
  }

  function addPersonalDictionaryWord(language: WritingLanguage, word: string) {
    updateSettings((draft) => {
      const trimmed = word.trim().normalize("NFC");
      if (!trimmed || draft.personalDictionary[language].some((item) => item.toLocaleLowerCase(language) === trimmed.toLocaleLowerCase(language))) return;
      draft.personalDictionary[language].push(trimmed);
    });
  }

  function removePersonalDictionaryWord(language: WritingLanguage, word: string) {
    updateSettings((draft) => {
      draft.personalDictionary[language] = draft.personalDictionary[language].filter((item) => item !== word);
    });
  }

  const activeVolumeId = activeVolume?.id ?? null;

  const addDrawing = useCallback((volumeId: string, stroke: WritingDrawingStroke) => {
    updateProject((draft) => {
      const volume = draft.volumes.find((candidate) => candidate.id === volumeId);
      if (volume) volume.documentDrawings.push(stroke);
    });
  }, [updateProject]);

  const undoDrawing = useCallback(() => {
    if (!activeVolumeId) return;
    updateProject((draft) => {
      const volume = draft.volumes.find((candidate) => candidate.id === activeVolumeId);
      volume?.documentDrawings.pop();
    });
  }, [activeVolumeId, updateProject]);

  const clearDrawings = useCallback(() => {
    if (!activeVolumeId) return;
    updateProject((draft) => {
      const volume = draft.volumes.find((candidate) => candidate.id === activeVolumeId);
      if (volume) volume.documentDrawings = [];
    });
  }, [activeVolumeId, updateProject]);

  function navigateToHeading(volumeId: string, entry: OutlineEntry) {
    selectVolume(volumeId);
    setNavigationTarget({ volumeId, text: entry.label, token: Date.now() });
  }

  const renameVolume = project.volumes.find((volume) => volume.id === renameVolumeId);
  const deleteVolume = project.volumes.find((volume) => volume.id === deleteVolumeId);
  const activeSession = activeVolume
    ? volumeSessions.find((session) => session.volumeId === activeVolume.id) ?? null
    : null;

  return (
    <div
      data-writing={active} data-panel={panel}
      className={`writing-workspace ${focusMode&&!tools&&panel!=="document"?"xp-quiet":""} flex min-h-0 min-w-0 max-w-full flex-1 flex-col overflow-hidden bg-[#0c0b0f] ${focusMode ? "fixed inset-0 z-50 w-full" : "w-full"}`}
      style={focusMode ? undefined : { height: normalWorkspaceHeight, maxHeight: normalWorkspaceHeight }}
    >
      <div className="mw-head">
        <button aria-expanded={panel==="studio"} aria-label={focusMode?"Sortir du focus":"Projet et navigation"} onClick={()=>focusMode?onToggleFocus():setPanel(panel==="studio"?null:"studio")}>
          {focusMode?<Minimize2/>:<BookOpen/>}<span>{project.name}</span>
        </button>
        <select aria-label="Volume actif" value={activeVolume?.id??""} onChange={e=>{selectVolume(e.target.value);setPanel(null)}}>
          {project.volumes.map(v=><option key={v.id} value={v.id}>{v.title}</option>)}
        </select>
        <button aria-expanded={panel==="document"} aria-label="Outils du manuscrit" onClick={()=>setPanel(panel==="document"?null:"document")}><Settings2/></button>
      </div>
      {panel&&<button className="mw-close" aria-label="Fermer le panneau" onClick={()=>setPanel(null)}/>}
      <header className="shrink-0 border-b border-white/8 bg-[#121117]">
        <div className="flex min-h-12 items-center gap-3 px-4 py-2 sm:px-5">
          <div className="min-w-0"><p className="truncate text-sm font-semibold text-white">{activeVolume?.title ?? "Espace d’écriture 2.1"}</p><p className="text-[11px] text-[#6f6976]">{project.name} · document DOCX natif</p></div>
          <div className="ml-auto flex min-w-0 items-center gap-2">
            <div className="hidden items-center gap-1.5 overflow-x-auto sm:flex">{(Object.keys(counterLabels) as WritingCounterKey[]).filter((key) => settings.writingCounters[key]).map((key) => <Counter key={key} label={counterLabels[key]} value={documentStats[key]} />)}</div>
            {focusMode&&<Button size="sm" className="xp-toggle" variant="outline" onClick={()=>setTools(!tools)}>{tools?"Masquer":"Outils"}</Button>}
            <CounterSettings settings={settings} updateSettings={updateSettings} />
            <WritingImportButton onImport={importWriting} />
            <WritingExportButton project={project} initialVolumeId={activeVolume?.id} compact />
            <div className={focusMode ? "" : "lg:hidden"}><Popover><PopoverTrigger asChild><Button size="sm" variant="outline" className="border-white/10" aria-label="Afficher le plan"><ListTree /><span className="hidden sm:inline">Plan</span></Button></PopoverTrigger><PopoverContent align="end" className="max-h-[72svh] w-80 overflow-y-auto border-white/10 bg-[#17151d] p-2 text-[#eeeaf2]"><PopoverHeader className="px-2 py-2"><PopoverTitle>Plan du projet</PopoverTitle></PopoverHeader><OutlinePanel project={project} activeVolumeId={activeVolume?.id ?? null} outlines={outlines} collapsedVolumes={collapsedVolumes} setCollapsedVolumes={setCollapsedVolumes} onSelectVolume={selectVolume} onNavigate={navigateToHeading} /></PopoverContent></Popover></div>
            <Button size="sm" variant="ghost" aria-label="Ouvrir les paramètres du Studio" onClick={onOpenSettings}><Settings2 /><span className="hidden md:inline">Paramètres</span></Button>
            <Button size="sm" variant="ghost" aria-label={focusMode ? "Quitter le mode focus" : "Activer le mode focus"} onClick={onToggleFocus}>{focusMode ? <Minimize2 /> : <Focus />}<span className="hidden sm:inline">{focusMode ? "Quitter" : "Focus"}</span></Button>
          </div>
        </div>

        <Tabs value={activeVolume?.id ?? ""} onValueChange={selectVolume} className="gap-0">
          <div className="flex items-center gap-2 overflow-x-auto border-t border-white/6 px-3 sm:px-5">
            <TabsList variant="line" className="h-10 shrink-0 gap-0 p-0">
              {project.volumes.map((volume) => <div key={volume.id} className="group/tab flex h-10 items-center">
                <TabsTrigger value={volume.id} className="h-10 max-w-52 px-3 text-xs data-[state=active]:text-[#ff8a95]"><BookOpen /><span className="truncate">{volume.title}</span></TabsTrigger>
                <DropdownMenu><DropdownMenuTrigger asChild><Button aria-label={`Options de ${volume.title}`} title={`Options de ${volume.title}`} size="icon-xs" variant="ghost" className="-ml-1 opacity-60 group-hover/tab:opacity-100"><MoreHorizontal /></Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem onSelect={() => openRenameVolume(volume)}><Pencil /> Renommer</DropdownMenuItem><DropdownMenuSeparator /><DropdownMenuItem variant="destructive" onSelect={() => { setDeleteVolumeId(volume.id); setDeleteVolumeConfirm(""); }}><Trash2 /> Supprimer</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
              </div>)}
            </TabsList>
            <Button aria-label="Ajouter un volume" title="Ajouter un volume" size="icon-xs" variant="ghost" className="shrink-0" onClick={addVolume}><Plus /></Button>
          </div>
        </Tabs>
        <div className="xp-tools">
          {!focusMode&&<button className="xp-plan" aria-pressed={plan} onClick={()=>setPlan(!plan)}><PanelLeft/>Plan</button>}
          <label className="flex items-center gap-1"><Columns2/><select aria-label="Comparer avec" value={reference?.id??""} onChange={e=>setComparison(e.target.value)}>
            <option value="">Comparer…</option>{project.volumes.filter(v=>v.id!==activeVolume?.id).map(v=><option key={v.id} value={v.id}>{v.title}</option>)}
          </select></label>
          <button onClick={mark}><Bookmark/>Signet</button>
          {marks.map((m,i)=>m.volume===activeVolume?.id&&<div className="xp-chip" key={i}>
           <button onClick={()=>{if(!engine.session(m.volume)?.restoreBookmark(m.target))toast.error("Ce repère n’est plus disponible.");}}>{m.label}</button>
           <button aria-label={"Retirer "+m.label} onClick={()=>storeMarks(marks.filter((_,k)=>k!==i))}>×</button></div>)}
        </div>
        {activeVolume && <WritingDocumentControls
          volume={activeVolume}
          settings={settings}
          onStatusChange={updateVolumeStatus}
          onPageFormatChange={applyVolumePageFormat}
          onPaperModeChange={(mode) => updateSettings((draft) => {
            draft.paperColorMode = mode;
            draft.paperBackground = mode === "light" ? "#ffffff" : "#15131a";
          })}
          onInsert={insertIntoDocument}
          onApplyFooter={applyVolumeFooter}
          onApplyLanguage={applyVolumeLanguage}
          onSpellcheckEnabledChange={updateVolumeSpellcheck}
          onAddPersonalWord={addPersonalDictionaryWord}
          onRemovePersonalWord={removePersonalDictionaryWord}
          commentsVisible={commentsVisible}
          onToggleComments={() => setCommentsVisible((current) => !current)}
          drawingEnabled={drawingEnabled}
          drawingColor={drawingColor}
          drawingSize={drawingSize}
          onDrawingEnabledChange={setDrawingEnabled}
          onDrawingColorChange={setDrawingColor}
          onDrawingSizeChange={setDrawingSize}
          onUndoDrawing={undoDrawing}
          onClearDrawings={clearDrawings}
        />}
      </header>

      <div className="flex min-h-0 min-w-0 max-w-full flex-1 overflow-hidden">
        {!focusMode && plan && !reference && <aside className="xp-outline hidden w-64 shrink-0 overflow-y-auto border-r border-white/8 bg-[#100f14] p-2 lg:block"><div className="mb-2 flex items-center gap-2 px-2 py-2 text-[11px] font-semibold uppercase tracking-[.14em] text-[#77717f]"><ListTree className="size-3.5" /> Plan DOCX</div><OutlinePanel project={project} activeVolumeId={activeVolume?.id ?? null} outlines={outlines} collapsedVolumes={collapsedVolumes} setCollapsedVolumes={setCollapsedVolumes} onSelectVolume={selectVolume} onNavigate={navigateToHeading} /></aside>}
        {reference&&<aside key={reference.id} aria-label="Volume de comparaison" className="xp-reference"><small>LECTURE SEULE · TEXTE</small><h3>{reference.title}</h3>
          <button className="xp-chip" onClick={()=>{setComparison(activeVolume?.id??"");selectVolume(reference.id);}}>Permuter</button>
          <button className="xp-chip" onClick={()=>setComparison("")}>Fermer</button>
          <article>{reference.documentText||stripHtml(reference.documentHtml)||getVolumePages(reference).map(p=>stripHtml(p.content)).join("\n")||"Volume vide"}</article>
        </aside>}
        {!activeVolume ? <EmptyWriting onAdd={addVolume} /> : <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden bg-[#28252d]">
          {volumeSessions.map((session) => {
            const volume = project.volumes.find((candidate) => candidate.id === session.volumeId);
            if (!volume || !session.blob) return null;
            const sessionActive = active && volume.id === activeVolume.id;
            return <div key={volume.id} className={sessionActive ? "flex min-h-0 min-w-0 flex-1" : "hidden"} aria-hidden={!sessionActive}>
              <engine.View
                projectId={project.id}
                volume={volume}
                settings={settings}
                documentBlob={session.blob}
                navigationTarget={navigationTarget?.volumeId === volume.id ? navigationTarget : null}
                onSnapshot={(snapshot) => applySnapshot(volume.id, snapshot)}
                active={sessionActive}
                commentsVisible={sessionActive && commentsVisible}
                drawingTool={{ enabled: sessionActive && drawingEnabled, color: drawingColor, size: drawingSize }}
                onAddDrawing={(stroke) => addDrawing(volume.id, stroke)}
                onError={(message) => toast.error(message)}
              />
            </div>;
          })}
          {!activeSession?.blob && <div className="grid flex-1 place-items-center p-8 text-center text-[#8f8996]">{activeSession?.error ? <div><FileText className="mx-auto mb-3 size-7" /><p>{activeSession.error}</p><Button className="mt-4" variant="outline" onClick={() => loadVolumeSession(activeVolume.id, true)}>Réessayer</Button></div> : <span className="flex items-center gap-2"><LoaderCircle className="size-4 animate-spin" /> Conversion et ouverture du DOCX…</span>}</div>}
        </div>}
      </div>

      <Dialog open={Boolean(renameVolume)} onOpenChange={(open) => !open && setRenameVolumeId(null)}><DialogContent className="border-white/10 bg-[#17151d] text-[#eeeaf2]"><DialogHeader><DialogTitle>Renommer le volume</DialogTitle><DialogDescription className="text-[#9c96a5]">Le nouveau nom sera également utilisé pour le fichier DOCX exporté.</DialogDescription></DialogHeader><Input autoFocus value={renameDraft} className="border-white/10 bg-black/20" onChange={(event) => setRenameDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") confirmRenameVolume(); }} /><DialogFooter><Button variant="ghost" onClick={() => setRenameVolumeId(null)}>Annuler</Button><Button disabled={!renameDraft.trim()} onClick={confirmRenameVolume}>Renommer</Button></DialogFooter></DialogContent></Dialog>

      <AlertDialog open={Boolean(deleteVolume)} onOpenChange={(open) => { if (!open) { setDeleteVolumeId(null); setDeleteVolumeConfirm(""); } }}><AlertDialogContent className="border-white/10 bg-[#17151d] text-[#eeeaf2]"><AlertDialogHeader><AlertDialogTitle>Supprimer « {deleteVolume?.title} » ?</AlertDialogTitle><AlertDialogDescription className="text-[#9c96a5]">Le document DOCX local de ce volume sera définitivement supprimé. Saisissez exactement son nom pour confirmer.</AlertDialogDescription></AlertDialogHeader><Input aria-label="Nom du volume à confirmer" value={deleteVolumeConfirm} placeholder={deleteVolume?.title} className="border-white/10 bg-black/20" onChange={(event) => setDeleteVolumeConfirm(event.target.value)} /><AlertDialogFooter><AlertDialogCancel className="border-white/10 bg-transparent">Annuler</AlertDialogCancel><AlertDialogAction variant="destructive" disabled={!deleteVolume || deleteVolumeConfirm !== deleteVolume.title} onClick={confirmDeleteVolume}>Supprimer le volume</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </div>
  );
}

function Counter({ label, value }: { label: string; value: number }) {
  return <span className="shrink-0 rounded-md border border-white/7 bg-white/3 px-2 py-1 text-[11px] text-[#8f8996]"><strong className="font-semibold text-[#d8d3dd]">{value.toLocaleString("fr-FR")}</strong> {label.toLocaleLowerCase("fr")}</span>;
}

function CounterSettings({ settings, updateSettings }: { settings: StudioSettings; updateSettings: (mutate: (draft: StudioSettings) => void) => void }) {
  return <Popover><PopoverTrigger asChild><Button aria-label="Choisir les compteurs" title="Choisir les compteurs" size="icon-xs" variant="ghost"><Settings2 /></Button></PopoverTrigger><PopoverContent align="end" className="w-72 border-white/10 bg-[#1b1821] text-[#eeeaf2]"><PopoverHeader className="mb-4"><PopoverTitle>Compteurs affichés</PopoverTitle></PopoverHeader><div className="grid gap-3">{(Object.keys(counterLabels) as WritingCounterKey[]).map((key) => <label key={key} className="flex cursor-pointer items-center gap-3 text-sm text-[#c8c2cf]"><Checkbox checked={settings.writingCounters[key]} onCheckedChange={(checked) => updateSettings((draft) => { draft.writingCounters[key] = checked === true; })} /><span>{counterLabels[key]}</span></label>)}</div><p className="mt-4 text-[11px] leading-4 text-[#77717f]">Les pages sont comptées par le moteur DOCX, après mise en page.</p></PopoverContent></Popover>;
}

function OutlinePanel({ project, activeVolumeId, outlines, collapsedVolumes, setCollapsedVolumes, onSelectVolume, onNavigate }: {
  project: StudioProject;
  activeVolumeId: string | null;
  outlines: Map<string, OutlineEntry[]>;
  collapsedVolumes: Set<string>;
  setCollapsedVolumes: React.Dispatch<React.SetStateAction<Set<string>>>;
  onSelectVolume: (volumeId: string) => void;
  onNavigate: (volumeId: string, entry: OutlineEntry) => void;
}) {
  return <div className="grid gap-1">{project.volumes.map((volume) => {
    const collapsed = collapsedVolumes.has(volume.id);
    const entries = outlines.get(volume.id) ?? [];
    return <Collapsible key={volume.id} open={!collapsed} onOpenChange={(open) => setCollapsedVolumes((current) => { const next = new Set(current); if (open) next.delete(volume.id); else next.add(volume.id); return next; })}>
      <div className={`flex items-center rounded-lg ${volume.id === activeVolumeId ? "bg-[#ef4f5f]/10 text-[#ff8a95]" : "text-[#aaa4b4] hover:bg-white/5 hover:text-white"}`}>
        <CollapsibleTrigger asChild><button type="button" aria-label={`${collapsed ? "Développer" : "Réduire"} le plan de ${volume.title}`} className="grid size-8 shrink-0 place-items-center rounded-lg">{collapsed ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}</button></CollapsibleTrigger>
        <button type="button" className="flex min-w-0 flex-1 items-center gap-2 py-2 pr-2.5 text-left text-xs font-medium" onClick={() => onSelectVolume(volume.id)}><BookOpen className="size-3.5 shrink-0" /><span className="truncate">{volume.title}</span></button>
      </div>
      <CollapsibleContent><div className="ml-4 border-l border-white/7 py-1 pl-2">{entries.length ? entries.map((entry) => <button key={`${entry.headingIndex}-${entry.label}`} type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-[#77717f] hover:bg-white/5 hover:text-[#ddd8e5]" style={{ paddingLeft: `${Math.max(8, (entry.level - 1) * 12 + 8)}px` }} onClick={() => onNavigate(volume.id, entry)}><FileText className="size-3 shrink-0" /><span className="truncate">{entry.label}</span></button>) : <button type="button" className="w-full rounded-md px-2 py-2 text-left text-[11px] italic text-[#5f5a65] hover:text-[#8f8996]" onClick={() => onSelectVolume(volume.id)}>Appliquez les styles Titre 1, 2 ou 3 dans le DOCX.</button>}</div></CollapsibleContent>
    </Collapsible>;
  })}</div>;
}

function extractOutline(volume: StudioVolume): OutlineEntry[] {
  if (volume.documentOutline.length) {
    return volume.documentOutline.map((entry, headingIndex) => ({ ...entry, headingIndex }));
  }
  const html = volume.documentHtml || getVolumePages(volume).map((page) => page.content).join("\n");
  const entries: OutlineEntry[] = [];
  const pattern = /<h([1-4])(?:\s[^>]*)?>([\s\S]*?)<\/h\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html))) {
    const label = stripHtml(match[2]);
    if (label) entries.push({ headingIndex: entries.length, level: Number(match[1]), label });
  }
  return entries;
}

function emptyStats() {
  return { words: 0, paragraphs: 0, pages: 0, characters: 0, symbols: 0 };
}

function EmptyWriting({ onAdd }: { onAdd: () => void }) {
  return <div className="grid flex-1 place-items-center p-8 text-center text-[#8f8996]"><div><BookOpen className="mx-auto mb-3 size-7" /><p>Ajoutez un volume pour commencer à écrire.</p><Button className="mt-4 bg-[#ef4f5f] text-white" onClick={onAdd}><Plus /> Ajouter un volume</Button></div></div>;
}
