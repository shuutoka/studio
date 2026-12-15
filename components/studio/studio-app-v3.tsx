"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronRight, FileArchive, FileText, HardDrive, Home, Images, Import, Library,
  Plus, Save, Scale, Settings,
} from "lucide-react";
import { toast } from "sonner";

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
  persistWorkspace, replaceLocalStudio,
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

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadProjects(), loadSettings()])
      .then(([storedProjects, storedSettings]) => {
        if (cancelled) return;
        recoveryProjects.current = storedProjects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        recoverySettings.current = migrateLegacyFonts(storedProjects, storedSettings);
        setBackupAvailable(storedProjects.length > 0 || storedSettings.revision > 1);
      })
      .catch(() => { if (!cancelled) toast.error("La copie locale de secours n’est pas disponible."); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const timer = window.setTimeout(() => {
      persistWorkspace(projects, settings).catch(() =>
        toast.error("La copie locale de secours n’a pas pu être actualisée."),
      );
    }, 350);
    return () => window.clearTimeout(timer);
  }, [projects, settings, loaded]);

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
    if (!hasUnsavedChanges) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsavedChanges]);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => undefined);
  }, []);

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

  const replacing = useRef(false);
  const importBackup = useCallback(async (file: File | undefined | null) => {
    if (file === undefined || replacing.current) return;
    if (loaded && activeProjectId) {
      toast.error("Pour importer, sauvegardez puis rouvrez le Studio depuis l’écran de démarrage.");
      return;
    }
    replacing.current = true;
    try {
      const backup = file ? await readStudioBackup(file) : null;
      if (!window.confirm("Remplacer tout l’espace local ? Un seul point de retour sera conservé. Conservez aussi une copie .efs externe.")) return;
      if (loaded) await persistWorkspace(projects, settings);
      if (!backup) {
        await replaceLocalStudio(null);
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
    launchQueue?.setConsumer((params) => {
      const handle = params.files[0];
      if (handle) void handle.getFile().then(importBackup);
    });
  }, [importBackup]);

  async function openProject(project: StudioProject, destination: Section = "dashboard", characterId?: string) {
    if (activeProjectId && activeProjectId !== project.id) {
      try {
        await Promise.all([flushOpenWritingDocuments(), saveOpenWritingDocumentSessions()]);
      } catch {
        toast.error("Changement annulé : un document n’a pas été enregistré.");
        return;
      }
    }
    setActiveProjectId(project.id);
    setProjectOpen(true);
    setSection(destination);
    setSelectedPageId(selectedPageByProjectRef.current.get(project.id) ?? firstPageId(project));
    setSelectedCharacterId(characterId ?? project.characters[0]?.id ?? null);
    setSelectedNoteId(project.notes[0]?.id ?? null);
  }

  function showGlobal(view: GlobalView) {
    void saveOpenWritingDocumentSessions().catch(() => toast.error("Position non enregistrée."));
    setProjectOpen(false);
    setFocusMode(false);
    setGlobalView(view);
  }

  function selectWritingPage(pageId: string) {
    if (activeProjectId) selectedPageByProjectRef.current.set(activeProjectId, pageId);
    setSelectedPageId(pageId);
  }

  function changeProjectSection(nextSection: Section) {
    if (section === "writing" && nextSection !== "writing") void saveOpenWritingDocumentSessions();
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
    await persistMedia(media);
    return media.map((item) => item.id);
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
    if ((removeBanner || bannerFile) && project.bannerMediaId) await deleteMedia(project.bannerMediaId).catch(() => undefined);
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
      await deleteStoredProject(deleteTarget.id);
    } catch {
      toast.error("Suppression annulée : erreur de stockage local.");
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

  return (
    <SidebarProvider defaultOpen>
      <div className={`studio-shell theme-${settings.theme} flex min-h-svh w-full bg-[#0c0b0f] text-[#eeeaf2]`}>
        <StudioSidebarV3
          activeProject={projectOpen ? activeProject : null} globalView={globalView} section={section}
          recentProjects={projects.slice(0, 4)} dirty={hasUnsavedChanges}
          onGlobal={showGlobal} onOpenProject={openProject} onSectionChange={changeProjectSection}
          onCreate={() => setCreateDialogOpen(true)} onSave={() => void saveAll()}
        />
        <SidebarInset className="min-w-0 bg-transparent">
          <StudioTopbarV3 activeProject={projectOpen ? activeProject : null} globalView={globalView} section={section} dirty={hasUnsavedChanges} extension={settings.backupExtension} onHome={() => showGlobal("home")} onSave={() => void saveAll()} />
          {!loaded ? <LoadingView /> : <>
            {activeProject && <ProjectWorkspace
              key={activeProject.id}
              project={activeProject} section={section} selectedPageId={selectedPageId}
              selectedCharacterId={selectedCharacterId} selectedNoteId={selectedNoteId}
              onSelectPage={selectWritingPage} onSelectCharacter={setSelectedCharacterId}
              onOpenCharacter={(id) => { setSelectedCharacterId(id); setSection("characters"); }}
              onSelectNote={setSelectedNoteId} updateProject={updateActiveProject}
              uploadMedia={uploadMedia} removeMedia={deleteMedia}
              onDeleteProject={() => setDeleteTarget(activeProject)} settings={settings}
              updateSettings={updateSettings} focusMode={focusMode}
              onToggleFocus={() => setFocusMode((current) => !current)}
              onOpenSettings={() => setSettingsDialogOpen(true)}
              visible={projectOpen}
            />}
            {!projectOpen && (globalView === "library" ? (
            <GlobalLibrary projects={projects} onOpenCharacter={openGlobalCharacter} />
          ) : globalView === "media" ? (
            <MediaGallery projects={projects} onOpenProject={(project) => openProject(project)} onOpenCharacter={(project, characterId) => { void openProject(project, "characters", characterId); }} onLinkCharacterImage={setCharacterImageLink} />
          ) : globalView === "settings" ? (
            <SettingsView settings={settings} updateSettings={updateSettings} onUploadFont={uploadFont} onRemoveFont={removeFont} onOpenLegal={() => showGlobal("legal")} />
          ) : globalView === "legal" ? (
            <LegalInformation />
          ) : (
            <HomeView projects={projects} onCreate={() => setCreateDialogOpen(true)} onImport={() => importInputRef.current?.click()} onOpen={openProject} onDelete={setDeleteTarget} onLibrary={() => showGlobal("library")} onCustomize={customizeProjectCard} />
          ))}
          </>}
        </SidebarInset>
      </div>

      <input ref={importInputRef} className="hidden" type="file" accept=".efs,.zip,.efstudio.zip,application/zip,application/vnd.enfer-fatal-studio" onChange={(event) => void importBackup(event.target.files?.[0])} />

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

      <Dialog open={startupOpen}>
        <DialogContent className="border-white/10 bg-[#17151d] text-[#eeeaf2]" onPointerDownOutside={(event) => event.preventDefault()} onEscapeKeyDown={(event) => event.preventDefault()}>
          <DialogHeader><div className="mb-2 grid size-12 place-items-center rounded-2xl bg-[#ef4f5f]/12 text-[#ef6977]"><FileArchive className="size-6" /></div><DialogTitle>Ouvrir Enfer Fatal Studio</DialogTitle><DialogDescription className="text-[#9c96a5]">Choisissez les données à charger pour cette session.</DialogDescription></DialogHeader>
          <div className="grid gap-3 py-2">
            <Button className="h-auto justify-start gap-4 bg-[#ef4f5f] p-4 text-left text-white hover:bg-[#ff6675]" onClick={() => importInputRef.current?.click()}><Import className="size-5" /><span><span className="block font-semibold">Charger une sauvegarde du PC</span><span className="mt-1 block text-xs font-normal text-white/75">Fichier .efs, .zip ou ancienne archive .efstudio.zip</span></span></Button>
            <Button variant="outline" className="h-auto justify-start gap-4 border-white/10 bg-white/3 p-4 text-left" disabled={!backupAvailable} onClick={restoreRecovery}><HardDrive className="size-5" /><span><span className="block font-semibold">Charger la sauvegarde de secours</span><span className="mt-1 block text-xs font-normal text-[#8f8996]">{backupAvailable ? "Récupérer la dernière copie locale automatique" : "Aucune copie locale disponible"}</span></span></Button>
            <Button variant="outline" onClick={() => void importBackup(null)}>Annuler le dernier remplacement local</Button>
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
    { id: "library" as const, label: "Personnages", icon: Library },
    { id: "media" as const, label: "Visionneuse", icon: Images },
    { id: "settings" as const, label: "Paramètres", icon: Settings },
  ];
  return <Sidebar collapsible="icon" className="border-r border-white/7 bg-[#111015]"><SidebarHeader className="px-3 py-4"><button className="flex items-center gap-3 rounded-xl p-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-[#ef4f5f]" onClick={() => onGlobal("home")}><img src="./icon-192.png" alt=""className="size-9 shrink-0 rounded-xl object-cover"/><span className="min-w-0 group-data-[collapsible=icon]:hidden"><span className="block truncate text-sm font-bold">Enfer Fatal Studio</span><span className="block text-[11px] text-[#77717f]">Studio local · 0.2.0</span></span></button></SidebarHeader><SidebarSeparator className="bg-white/7" /><SidebarContent><SidebarGroup><SidebarMenu>{globalItems.map((item) => { const Icon = item.icon; return <SidebarMenuItem key={item.id}><SidebarMenuButton tooltip={item.label} isActive={!activeProject && globalView === item.id} onClick={() => onGlobal(item.id)}><Icon /><span>{item.label}</span></SidebarMenuButton></SidebarMenuItem>; })}<SidebarMenuItem><SidebarMenuButton tooltip="Nouveau projet" onClick={onCreate}><Plus /><span>Nouveau projet</span></SidebarMenuButton></SidebarMenuItem></SidebarMenu></SidebarGroup>{activeProject ? <SidebarGroup><SidebarGroupLabel className="uppercase tracking-[.12em]">{activeProject.name}</SidebarGroupLabel><SidebarGroupContent><SidebarMenu>{sectionItems.map((item) => { const Icon = item.icon; return <SidebarMenuItem key={item.id}><SidebarMenuButton tooltip={item.label} isActive={section === item.id} onClick={() => onSectionChange(item.id)}><Icon /><span>{item.label}</span></SidebarMenuButton></SidebarMenuItem>; })}</SidebarMenu></SidebarGroupContent></SidebarGroup> : <SidebarGroup><SidebarGroupLabel className="uppercase tracking-[.12em]">Récents</SidebarGroupLabel><SidebarGroupContent><SidebarMenu>{recentProjects.map((project) => <SidebarMenuItem key={project.id}><SidebarMenuButton tooltip={project.name} onClick={() => onOpenProject(project)}><FileText /><span>{project.name}</span></SidebarMenuButton></SidebarMenuItem>)}</SidebarMenu></SidebarGroupContent></SidebarGroup>}</SidebarContent><SidebarFooter><SidebarMenu><SidebarMenuItem><SidebarMenuButton tooltip="Informations légales" isActive={!activeProject && globalView === "legal"} onClick={() => onGlobal("legal")}><Scale /><span>Informations légales</span></SidebarMenuButton></SidebarMenuItem></SidebarMenu><button className={`flex items-center gap-2 rounded-lg p-2 text-xs group-data-[collapsible=icon]:justify-center ${dirty ? "bg-[#e6b35f]/8 text-[#e6b35f]" : "bg-[#58c68a]/8 text-[#7fc99c]"}`} onClick={onSave}><Save className="size-4" /><span className="group-data-[collapsible=icon]:hidden">{dirty ? "Sauvegarder les projets" : "Tout est enregistré"}</span></button></SidebarFooter><SidebarRail /></Sidebar>;
}

function StudioTopbarV3({ activeProject, globalView, section, dirty, extension, onHome, onSave }: { activeProject: StudioProject | null; globalView: GlobalView; section: Section; dirty: boolean; extension: "efs" | "zip"; onHome: () => void; onSave: () => void }) {
  const sectionName = sectionItems.find((item) => item.id === section)?.label;
  const globalLabel = { home: "Accueil", library: "Personnages", media: "Visionneuse", settings: "Paramètres", legal: "Informations légales" }[globalView];
  return <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-3 border-b border-white/7 bg-[#0c0b0f]/92 px-4 backdrop-blur-xl sm:px-6"><SidebarTrigger className="text-[#aaa4b4]" /><div className="flex min-w-0 items-center gap-2 text-sm"><button className="text-[#77717f] hover:text-white" onClick={onHome}>Studio</button><ChevronRight className="size-4 text-[#4e4953]" />{activeProject ? <><span className="max-w-40 truncate font-medium text-[#dcd7e3]">{activeProject.name}</span><ChevronRight className="hidden size-4 text-[#4e4953] sm:block" /><span className="hidden text-[#77717f] sm:block">{sectionName}</span></> : <span className="text-[#dcd7e3]">{globalLabel}</span>}</div><div className="ml-auto flex items-center gap-3"><span className={`hidden items-center gap-2 text-xs sm:flex ${dirty ? "text-[#e6b35f]" : "text-[#7fc99c]"}`}><span className={`size-1.5 rounded-full ${dirty ? "bg-[#e6b35f]" : "bg-[#58c68a]"}`} />{dirty ? "Modifications non sauvegardées" : "Tout est enregistré"}</span><Button size="sm" className="bg-[#ef4f5f] text-white hover:bg-[#ff6675]" onClick={onSave}><Save /><span className="hidden sm:inline">Sauvegarder .{extension}</span></Button></div></header>;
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
