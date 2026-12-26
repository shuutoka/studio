import type { FooterFormat, FooterType, PageFormat, StudioVolume, WritingLanguage } from "@/lib/studio";

export type ActiveWritingDocument = {
  bookmark:()=>unknown;
  restoreBookmark:(target:unknown)=>boolean;
  flush: () => Promise<void>;
  metadata: () => Pick<StudioVolume, 'documentText' | 'documentHtml' | 'documentPageCount' | 'documentOutline' | 'documentEngine'>;
  saveSessionState: () => Promise<void>;
  exportDocx: () => Promise<Blob>;
  getText: () => string;
  print: (documentTitle: string) => boolean;
  navigateToText: (text: string) => void;
  insertText: (text: string) => boolean;
  applyFooter: (type: FooterType, text: string, format: FooterFormat) => Promise<void>;
  applyPageFormat: (format: PageFormat) => Promise<void>;
  applyLanguage: (language: WritingLanguage, scope: "document" | "selection") => Promise<void>;
};

const activeDocuments = new Map<string, ActiveWritingDocument>();

export function registerActiveWritingDocument(
  volumeId: string,
  document: ActiveWritingDocument,
) {
  activeDocuments.set(volumeId, document);
  return () => {
    if (activeDocuments.get(volumeId) === document) activeDocuments.delete(volumeId);
  };
}

export function getActiveWritingDocument(volumeId: string) {
  return activeDocuments.get(volumeId) ?? null;
}

export async function flushOpenWritingDocuments() {
  const entries = [...activeDocuments.entries()];
  await Promise.all(entries.map(([, document]) => document.flush()));
  return new Map(entries.map(([id, document]) => [id, document.metadata()]));
}

export async function saveOpenWritingDocumentSessions() {
  await Promise.all([...activeDocuments.values()].map((document) => document.saveSessionState()));
}
