import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

import { loadAllMedia } from "@/lib/studio-db";
import {
  createDefaultSettings,
  normalizeImportedProject,
  normalizeProject,
  normalizeSettings,
  type StudioMedia,
  type StudioProject,
  type StudioSettings,
} from "@/lib/studio";
import { writingDocumentMediaId } from "@/lib/writing-document-id";

type ManifestMedia = Omit<StudioMedia, "blob"> & { path: string };

export type StudioBackup = {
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

function referencedIds(projects: StudioProject[], settings: StudioSettings) {
  const referencedMediaIds = new Set([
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

function checkResources({ projects, settings, media }: StudioBackup) {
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

export async function createStudioBackup(
  projects: StudioProject[],
  settings: StudioSettings,
  outputExtension: "efs" | "zip" = settings.backupExtension,
) {
  const referencedMediaIds = referencedIds(projects, settings);
  const owners = new Set(projects.map(project => project.id));
  const media = (await loadAllMedia()).filter((item) =>
    referencedMediaIds.has(item.id) || (owners.has(item.projectId) && item.kind !== "writing-docx"));
  checkResources({ projects, settings, media });
  const mediaEntries: Record<string, Uint8Array> = {};
  const manifestMedia: ManifestMedia[] = [];

  for (const item of media) {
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
    formatVersion: 14,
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
    archive = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter(entry) {
      total += entry.originalSize;
      checkCapacity(names.size + 1, total);
      if (names.has(entry.name)) throw new RangeError("Entrée en double dans la sauvegarde.");
      names.add(entry.name);
      return true;
    } });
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

  if (manifest.formatVersion !== undefined && (!Number.isInteger(manifest.formatVersion) || manifest.formatVersion > 14 || manifest.formatVersion < 1)) {
    throw new Error("Version de sauvegarde incompatible.");
  }
  if (manifest.format === "enfer-fatal-studio-backup") {
    const studioFile = archive["studio.json"];
    if (!studioFile) throw new Error("Les données globales du Studio sont manquantes.");
    const data = JSON.parse(strFromU8(studioFile)) as { projects?: unknown[]; settings?: unknown };
    if (!Array.isArray(data.projects) || (manifest.projectCount !== undefined && manifest.projectCount !== data.projects.length)) {
      throw new Error("Liste de projets incomplète.");
    }
    const projects = data.projects.map(normalizeProject);
    const settings = mergeLegacyFonts(projects, normalizeSettings(data.settings));
    return checkResources({ projects, settings, media: readMedia(archive, manifest.media ?? []) });
  }

  // Compatibility with the previous one-project .efstudio.zip format.
  if (manifest.format === "enfer-fatal-studio" && archive["project.json"]) {
    const project = normalizeImportedProject(JSON.parse(strFromU8(archive["project.json"])));
    const settings = mergeLegacyFonts([project], createDefaultSettings());
    return checkResources({ projects: [project], settings, media: readMedia(archive, manifest.media ?? []) });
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
  return entries.flatMap((item) => {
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

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
