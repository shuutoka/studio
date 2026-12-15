import { safeFilename } from "@/lib/project-file";
import { getWritingDocumentStats, type StudioProject } from "@/lib/studio";

export function getManuscriptPageCount(project: StudioProject, volumeId: string) {
  const volume = project.volumes.find((candidate) => candidate.id === volumeId);
  if (!volume) return 0;
  return getWritingDocumentStats(volume).pages;
}

export function getManuscriptFilename(project: StudioProject, volumeId: string) {
  const volume = project.volumes.find((candidate) => candidate.id === volumeId);
  if (!volume) return safeFilename(project.name);
  return safeFilename(`${project.name}-${volume.title}`).replace(/-+/g, "-");
}
