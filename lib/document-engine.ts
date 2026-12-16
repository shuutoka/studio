import type {ComponentType} from "react";
import type {StudioVolume,StudioSettings,WritingDrawingStroke,StudioProject} from "./studio";
import type {ActiveWritingDocument} from "./writing-editor-registry";
import type {ImportedWritingDocument} from "./writing-import";
import type {NativeWritingExportFormat, NativeWritingExportResult} from "./writing-native-export";

export type WritingDocumentSnapshot={
  text:string;html:string;pageCount:number;outline:StudioVolume["documentOutline"];
};
export type DocumentViewProps={
  projectId:string;volume:StudioVolume;settings:StudioSettings;documentBlob:Blob;
  navigationTarget?:{text:string;token:number}|null;
  onSnapshot:(snapshot:WritingDocumentSnapshot)=>void;
  onError:(message:string)=>void;
  active:boolean;commentsVisible:boolean;
  drawingTool:{enabled:boolean;color:string;size:number};
  onAddDrawing:(stroke:WritingDrawingStroke)=>void;
};

// The view owns rendering, selection, proofing UI and edit notifications.
// Neither engine-specific handles nor DOM nodes belong to the project model.
export interface StudioDocumentEngine {
  View:ComponentType<DocumentViewProps>;
  open:(project:StudioProject,volumeId:string)=>Promise<Blob>;
  inspect:(blob:Blob)=>Promise<Pick<WritingDocumentSnapshot,"text"|"outline">>;
  save:(projectId:string,volumeId:string,title:string,blob:Blob)=>Promise<void>;
  session:(volumeId:string)=>ActiveWritingDocument|null;
  stats:(volume:StudioVolume)=>ReturnType<typeof import("./studio").getWritingDocumentStats>;
  read:(file:File)=>Promise<ImportedWritingDocument>;
  exportDocument:(project:StudioProject,volumeId:string,format:NativeWritingExportFormat)=>Promise<NativeWritingExportResult>;
}
export function stablePageCount(metrics:number|undefined,rendered:number,previous:number){
  if(typeof metrics==="number"&&Number.isSafeInteger(metrics)&&metrics>0)return metrics;
  return Math.max(1,previous,rendered);
}
