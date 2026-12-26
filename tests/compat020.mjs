// Run from the current source root with the original 0.2.0 extracted alongside it.
import {createServer} from "vite";
import {resolve} from "node:path";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import {JSDOM} from "jsdom";
const {window}=new JSDOM("");
for(const k of ["DOMParser","Node","Element","HTMLElement","document","XMLSerializer"])globalThis[k]=window[k];
async function open(dir){
  const root=resolve(dir);
  return createServer({root,configFile:false,server:{middlewareMode:true,hmr:false,ws:false},resolve:{alias:{"@":root}}});
}
const old=await open(process.env.LEGACY??"../legacy020");
const core=await open(".");
try{
  const {createBlankProject,createDefaultSettings}=await old.ssrLoadModule("/lib/studio.ts");
  const {createStudioBackup}=await old.ssrLoadModule("/lib/project-file.ts");
  const {readStudioBackup}=await core.ssrLoadModule("/lib/project-file.ts");
  const {loadOrCreateWritingDocument}=await old.ssrLoadModule("/lib/writing-document.ts");
  const p=createBlankProject("Témoin 0.2.0");
  p.notes.push({id:"note",title:"Été",content:"L’ascenseur"});
  const vol=p.volumes[0];
  const doc=await loadOrCreateWritingDocument(p,vol.id);
  for(const ext of ["zip","efs"]){
    const archive=await createStudioBackup([p],createDefaultSettings(),ext);
    const data=await readStudioBackup(archive.blob);
    assert.deepEqual(data.projects[0].notes,p.notes);
    assert.deepEqual(await doc.arrayBuffer(),await data.media[0].blob.arrayBuffer());
    console.log(ext,process.env.LEGACY??"0.2.0","→ Creative OK");
  }
}finally{await old.close();await core.close();}
