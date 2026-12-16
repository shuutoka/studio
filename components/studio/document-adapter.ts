import type {StudioDocumentEngine} from "@/lib/document-engine";
import {getWritingDocumentStats} from "@/lib/studio";
import {getActiveWritingDocument} from "@/lib/writing-editor-registry";
import {extractDocxText,extractDocxOutline,ensureStudioDocxStyles} from "@/lib/writing-docx";
import {loadOrCreateWritingDocument,persistWritingDocument} from "@/lib/writing-document";
import {readWritingDocument} from "@/lib/writing-import";
import {exportNativeWriting} from "@/lib/writing-native-export";
import {SuperDocWritingEditor} from "./superdoc-writing-editor";

export const engine:StudioDocumentEngine={
  View:SuperDocWritingEditor,
  async open(project,id){
    const original=await loadOrCreateWritingDocument(project,id);
    // Do not overwrite an existing DOCX simply because it has been viewed.
    return ensureStudioDocxStyles(original);
  },
  inspect:async(blob)=>({text:await extractDocxText(blob),outline:await extractDocxOutline(blob)}),
  save:persistWritingDocument,
  session:getActiveWritingDocument,
  stats:getWritingDocumentStats,
  read:readWritingDocument,
  exportDocument:exportNativeWriting,
};
