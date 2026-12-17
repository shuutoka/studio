import {assets} from "./universe";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

import {migratePortable,verifyZip} from "./migrations/portable";
import { loadAllMedia } from "@/lib/studio-db";
import {
  createDefaultSettings,
  normalizeSettings,
  type StudioMedia,
  type StudioProject,
  type StudioSettings,
} from "@/lib/studio";
import { writingDocumentMediaId } from "@/lib/writing-document-id";

type ManifestMedia = Omit<StudioMedia, "blob"> & { path: string };

export type StudioBackup = {
  report?:string[];
  projects: StudioProject[];
  settings: StudioSettings;
  media: StudioMedia[];
};

export function safeFilename(name: string) {
  return (
    name
      .replace(/\.(efs|zip)$/i, "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9-_.]+/g, "-")
      .replace(/^-+|-+$/g, "") || "enfer-fatal-studio"
  );
}

export async function downloadStudioBackup(
  projects: StudioProject[],
  settings: StudioSettings,
) {
  const backup = await createStudioBackup(projects, settings);
  downloadBlob(backup.blob, backup.filename);
}

export function referencedIds(projects: StudioProject[], settings: StudioSettings) {
  const referencedMediaIds = new Set([
    ...projects.flatMap(assets),
    ...settings.customFonts.map((font) => font.mediaId),
    ...projects.flatMap((project) => project.bannerMediaId ? [project.bannerMediaId] : []),
    ...projects.flatMap((project) => project.volumes.map((volume) => writingDocumentMediaId(volume.id))),
    ...projects.flatMap((project) => project.characters.flatMap((character) => [
      ...character.imageIds,
      ...character.outfits.flatMap((outfit) => outfit.imageIds),
    ])),
    ...projects.flatMap((project) => project.boards.flatMap((board) => [
      ...(board.bannerMediaId ? [board.bannerMediaId] : []),
      ...board.nodes.flatMap((node) => node.imageId ? [node.imageId] : []),
      ...board.history.flatMap((entry) => [
        ...(entry.snapshot.bannerMediaId ? [entry.snapshot.bannerMediaId] : []),
        ...entry.snapshot.nodes.flatMap((node) => node.imageId ? [node.imageId] : []),
      ]),
    ])),
  ]);
  return referencedMediaIds;
}

export function checkResources({ projects, settings, media }: StudioBackup) {
  function unique(ids: string[]) {
    if (ids.some(id => !id?.trim()) || new Set(ids).size !== ids.length) {
      throw new Error("Identifiants absents ou en double dans la sauvegarde.");
    }
  }
  unique(projects.map(p => p.id));
  const volumes = projects.flatMap(p => p.volumes);
  unique(volumes.map(v => v.id));
  unique(media.map(m => m.id));
  const required = referencedIds(projects, settings);
  for (const volume of volumes) {
    // Un volume neuf peut ne pas avoir été ouvert. Le HTML historique est autonome.
    if (volume.documentEngine !== "superdoc" ||
        (!volume.documentText && !volume.documentHtml && volume.documentPageCount <= 1)) {
      required.delete(writingDocumentMediaId(volume.id));
    }
  }
  for (const item of media) {
    if (!item.blob.size) throw new Error("Ressource vide : " + item.id);
    required.delete(item.id);
  }
  if (required.size) throw new Error("Ressource manquante : " + [...required][0]);
  return { projects, settings, media };
}

export async function collectBackup(projects: StudioProject[],settings: StudioSettings, all?:StudioMedia[]) {
  const ids=referencedIds(projects,settings);
  const owners=new Set(projects.map(p=>p.id));
  const media=(all ?? await loadAllMedia()).filter(item=>ids.has(item.id) ||
    (owners.has(item.projectId) && item.kind!=="writing-docx")).sort((a,b)=>a.id.localeCompare(b.id));
  return checkResources({projects,settings,media});
}

export async function createStudioBackup(
  projects: StudioProject[],
  settings: StudioSettings,
  outputExtension: "efs" | "zip" = settings.backupExtension,
) {
  const {media}=await collectBackup(projects,settings);
  const mediaEntries: Record<string, Uint8Array> = {};
  const manifestMedia: ManifestMedia[] = [];

  for (const item of media) {
    if(/[\\/]/.test(item.id))throw new Error("Identifiant de ressource invalide.");
    const path = `media/${item.id}-${safeFilename(item.name)}`;
    mediaEntries[path] = new Uint8Array(await item.blob.arrayBuffer());
    manifestMedia.push({
      id: item.id,
      projectId: item.projectId,
      kind: item.kind,
      name: item.name,
      mimeType: item.mimeType,
      createdAt: item.createdAt,
      path,
    });
  }

  const savedProjects = projects.map((project) => ({
    ...project,
    savedRevision: project.revision,
  }));
  const savedSettings = { ...settings, savedRevision: settings.revision };
  const manifest = {
    format: "enfer-fatal-studio-backup",
    formatVersion: 15,
    exportedAt: new Date().toISOString(),
    projectCount: savedProjects.length,
    media: manifestMedia,
  };
  const entries = {
      "manifest.json": strToU8(JSON.stringify(manifest, null, 2)),
      "studio.json": strToU8(JSON.stringify({ projects: savedProjects, settings: savedSettings }, null, 2)),
      ...mediaEntries,
  };
  checkCapacity(Object.keys(entries).length, Object.values(entries).reduce((sum, bytes) => sum + bytes.length, 0));
  const archive = zipSync(
    entries,
    { level: outputExtension === "efs" ? 0 : 6 },
  );
  const payload = new Uint8Array(archive.byteLength);
  payload.set(archive);
  const mime = outputExtension === "efs"
    ? "application/vnd.enfer-fatal-studio"
    : "application/zip";
  return {
    blob: new Blob([payload.buffer], { type: mime }),
    filename: `${safeFilename(settings.backupFilename)}.${outputExtension}`,
  };
}

function checkCapacity(count: number, bytes: number) {
  if (count > 30000 || bytes > 512 * 1024 ** 2) {
    throw new RangeError("Capacité dépassée (512 Mio décompressés, 30 000 entrées).");
  }
}

export async function readStudioBackup(file: File): Promise<StudioBackup> {
  let archive: Record<string, Uint8Array>;
  try {
    const names = new Set<string>();
    let total = 0;
    const bytes=new Uint8Array(await file.arrayBuffer());
    archive = unzipSync(bytes, { filter(entry) {
      total += entry.originalSize;
      checkCapacity(names.size + 1, total);
      if (names.has(entry.name)) throw new RangeError("Entrée en double dans la sauvegarde.");
      names.add(entry.name);
      return true;
    } });
    verifyZip(bytes,archive);
  } catch (error) {
    if (error instanceof RangeError) throw error;
    throw new Error("Le fichier n’est pas une archive EFS ou ZIP valide.");
  }

  const manifestFile = archive["manifest.json"];
  if (!manifestFile) throw new Error("Le manifeste de sauvegarde est manquant.");
  const manifest = JSON.parse(strFromU8(manifestFile)) as {
    format?: string;
    formatVersion?: number;
    projectCount?: number;
    media?: ManifestMedia[];
  };

  if (manifest.formatVersion !== undefined && (!Number.isInteger(manifest.formatVersion) || manifest.formatVersion > 15 || manifest.formatVersion < 1)) {
    throw new Error("Version de sauvegarde incompatible.");
  }
  for(const entry of manifest.media??[]){
    if(entry.kind!=="writing-docx"&&!entry.id?.startsWith("writing-docx-"))continue;
    const doc=archive[entry.path];
    if(!doc) throw new Error("DOCX manquant : "+entry.name);
    let total=0;
    try{
      const parts=unzipSync(doc,{filter(file){
        total+=file.originalSize;checkCapacity(1,total);return true;
      }});
      verifyZip(doc,parts);
      if(!parts["word/document.xml"]?.length||!parts["[Content_Types].xml"]?.length)throw new Error();
    }catch{throw new Error("DOCX interne illisible : "+entry.name);}
  }
  const version=manifest.formatVersion??1;
  const report=[manifest.format==="enfer-fatal-studio"?"Archive historique .efstudio.zip":"EFS v"+version,"CRC vérifiés", (manifest.media?.length??0)+" ressources"];
  if (manifest.format === "enfer-fatal-studio-backup") {
    const studioFile = archive["studio.json"];
    if (!studioFile) throw new Error("Les données globales du Studio sont manquantes.");
    const data = JSON.parse(strFromU8(studioFile)) as { projects?: unknown[]; settings?: unknown };
    if (!Array.isArray(data.projects) || (manifest.projectCount !== undefined && manifest.projectCount !== data.projects.length)) {
      throw new Error("Liste de projets incomplète.");
    }
    const projects = migratePortable(data.projects,version,report);
    const settings = mergeLegacyFonts(projects, normalizeSettings(data.settings));
    return { ...checkResources({ projects, settings, media: readMedia(archive, manifest.media ?? []) }),report };
  }

  // Compatibility with the previous one-project .efstudio.zip format.
  if (manifest.format === "enfer-fatal-studio" && archive["project.json"]) {
    const project = migratePortable([JSON.parse(strFromU8(archive["project.json"]))],version,report)[0];
    const settings = mergeLegacyFonts([project], createDefaultSettings());
    return { ...checkResources({ projects: [project], settings, media: readMedia(archive, manifest.media ?? []) }),report };
  }

  throw new Error("Ce fichier n’est pas une sauvegarde Enfer Fatal Studio reconnue.");
}

function mergeLegacyFonts(projects: StudioProject[], settings: StudioSettings) {
  const known = new Set(settings.customFonts.map((font) => font.mediaId));
  const legacy = projects.flatMap((project) => project.customFonts).filter((font) => {
    if (known.has(font.mediaId)) return false;
    known.add(font.mediaId);
    return true;
  });
  return { ...settings, customFonts: [...settings.customFonts, ...legacy] };
}

function readMedia(archive: Record<string, Uint8Array>, entries: ManifestMedia[]) {
  const seen=new Set<string>();
  return entries.flatMap((item) => {
    if(!item.path?.startsWith("media/")||seen.has(item.path))throw new Error("Chemin de ressource invalide ou dupliqué.");
    seen.add(item.path);
    const bytes = archive[item.path];
    if (!bytes) throw new Error("Ressource manquante : " + item.path);
    const payload = new Uint8Array(bytes.byteLength);
    payload.set(bytes);
    return [{
      id: item.id,
      projectId: item.projectId,
      kind: item.kind,
      name: item.name,
      mimeType: item.mimeType,
      createdAt: item.createdAt,
      blob: new Blob([payload.buffer], { type: item.mimeType }),
    } satisfies StudioMedia];
  });
}

export async function mergeProjects(current:StudioBackup,incoming:StudioBackup,ids:string[]){
  const selected=incoming.projects.filter(p=>ids.includes(p.id));
  if(!selected.length||selected.some(p=>current.projects.some(q=>p.id===q.id)))
    throw new Error("Projet déjà présent ou sélection vide. Aucun remplacement.");
  const part=await collectBackup(selected,incoming.settings,incoming.media);
  const media=[...current.media];
  for(const item of part.media){
    const same=media.find(m=>m.id===item.id);
    if(!same){media.push(item);continue;}
    const bytes=new Uint8Array(await item.blob.arrayBuffer());
    const other=new Uint8Array(await same.blob.arrayBuffer());
    if(bytes.length!==other.length||bytes.some((v,i)=>v!==other[i]))
      throw new Error("Conflit de ressources : "+item.name);
  }
  const projects=[...current.projects,...selected];
  const settings=mergeLegacyFonts(selected,structuredClone(current.settings));
  for(const font of incoming.settings.customFonts){
    if(!settings.customFonts.some(f=>f.mediaId===font.mediaId))settings.customFonts.push(font);
  }
  settings.revision++;
  return checkResources({projects,settings,media});
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
