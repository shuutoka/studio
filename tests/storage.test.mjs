import assert from "node:assert/strict";
import test, { after } from "node:test";
import "fake-indexeddb/auto";
import { strToU8, zipSync } from "fflate";
import { createServer } from "vite";
const vite = await createServer({configFile:false, appType:"custom",
  server:{middlewareMode:true,hmr:false}, resolve:{alias:{"@":process.cwd()}}});
after(() => vite.close());
const db = await vite.ssrLoadModule("/lib/studio-db.ts");
const {createStudioBackup, readStudioBackup} = await vite.ssrLoadModule("/lib/project-file.ts");
const {createDefaultSettings,createBlankProject} = await vite.ssrLoadModule("/lib/studio.ts");
const settings = createDefaultSettings();
const original = createBlankProject("Original");
const fixture = (manifest, data, name="studio.json") => new File([zipSync({
  "manifest.json":strToU8(JSON.stringify(manifest)),[name]:strToU8(JSON.stringify(data))
})],["test.efs"]);
const manifest = {format:"enfer-fatal-studio-backup", formatVersion:14};
const data = {projects:[original], settings};

test("synthetic v14 round trip preserves actual image bytes", async () => {
  const project = structuredClone(original);
  project.bannerMediaId="banner";
  await db.persistMedia({id:"banner",name:"img.png",projectId:project.id,kind:"project-banner",
    mimeType:"image/png",createdAt:"now",blob:new Blob([new Uint8Array([0,24,255])])});
  const result = await createStudioBackup([project],settings);
  const reopened = await readStudioBackup(result.blob);
  assert.equal(reopened.projects[0].bannerMediaId,"banner");
  assert.deepEqual([...new Uint8Array(await reopened.media[0].blob.arrayBuffer())],[0,24,255]);
});
test("synthetic efstudio.zip keeps HTML and does not change original", async () => {
  const old = structuredClone(original);
  old.schemaVersion=3;
  delete old.volumes[0].documentEngine;
  old.volumes[0].chapters[0].pages[0].content="<b>Été</b>";
  const file=fixture({format:"enfer-fatal-studio"},old,"project.json");
  const bytes=await file.arrayBuffer();
  const result=await readStudioBackup(file);
  assert.equal(result.projects[0].volumes[0].documentEngine,"legacy-html");
  assert.equal(result.projects[0].volumes[0].chapters[0].pages[0].content,"<b>Été</b>");
  assert.deepEqual(await file.arrayBuffer(),bytes);
});
test("rejects unreadable, incomplete, duplicate and future archives",async()=>{
  await assert.rejects(readStudioBackup(new Blob(["bad"])),/valide/);
  for(const [m,d] of [[{formatVersion:16},data],[{projectCount:2},data],[{},{}],
    [{media:[{path:"missing"}]},data],[{},{projects:[original,original]}],
    [{},{projects:[{...original,schemaVersion:99}]}]]) {
    await assert.rejects(readStudioBackup(fixture({...manifest,...m},d)));
  }
});

test("outer ZIP may be sound but its embedded DOCX must be readable",async()=>{
  const id="writing-docx-"+original.volumes[0].id;
  const path="media/"+id+".docx";
  const blob=new Blob([zipSync({"manifest.json":strToU8(JSON.stringify({...manifest,media:[{id,path,kind:"writing-docx"}]})),
    "studio.json":strToU8(JSON.stringify(data)),[path]:strToU8("invalid docx")})]);
  await assert.rejects(readStudioBackup(blob),/DOCX interne/);
});
test("missing canonical DOCX blocks export and import",async()=>{
  const project=structuredClone(original);
  project.volumes[0].documentText="Ne pas perdre";
  await assert.rejects(createStudioBackup([project],settings),/manquante/);
  await assert.rejects(readStudioBackup(fixture(manifest,{projects:[project],settings})),/manquante/);
});
test("abort after clear rolls back projects, media and previous checkpoint",async()=>{
  await db.persistWorkspace([original],settings);
  const next=createBlankProject("Deux");
  await db.replaceLocalStudio({projects:[next],media:[],settings});
  assert.equal((await db.loadProjects())[0].id,next.id);
  await assert.rejects(db.replaceLocalStudio({projects:[original],media:[{id:"bad",fn:()=>1}],settings}));
  assert.equal((await db.loadProjects())[0].id,next.id);
  await db.replaceLocalStudio(null);
  assert.equal((await db.loadProjects())[0].id,original.id);
  assert.equal((await db.loadMedia("banner")).blob.size,3);
});
test("flush failure propagates and a later retry succeeds",async()=>{
  const registry=await vite.ssrLoadModule("/lib/writing-editor-registry.ts");
  let failed=true;
  const dispose=registry.registerActiveWritingDocument("id",{flush:async()=>{
    if(failed) throw new Error("Quota");
  },metadata:()=>({documentText:"Dernière frappe"})});
  await assert.rejects(registry.flushOpenWritingDocuments(),/Quota/);
  failed=false;
  assert.equal((await registry.flushOpenWritingDocuments()).get("id").documentText,"Dernière frappe");
  dispose();
});

const history=await vite.ssrLoadModule("/lib/recovery.ts");
const {mergeProjects}=await vite.ssrLoadModule("/lib/project-file.ts");
test("ten rotating automatic points, deduplication, copy and independent restoration",async()=>{
  const media=[await db.loadMedia("banner")];
  const sample={...data,media};
  const first=await history.checkpoint(sample,"manuel");
  const duplicate=await history.checkpoint(sample,"auto",true);
  assert.equal(duplicate.points.length,1);
  for(let n=0;n<12;n++){
    await history.checkpoint({...sample,settings:{...settings,revision:10+n}},"auto",true);
  }
  const last=await history.recoveryStatus();
  assert.equal(last.points.length,11);
  assert.equal(new Set(last.points.flatMap(p=>p.blobs)).size,12);
  const copy=await history.managePoint(first.points[0].id,true);
  await history.managePoint(first.points[0].id,false);
  const restored=await history.restorePoint(copy.points[0].id);
  assert.equal(restored.projects[0].name,"Original");
  assert.equal(restored.media[0].blob.size,3);
  const dbHandle=await db.openDatabase();
  const tx=dbHandle.transaction("settings","readwrite");
  tx.objectStore("settings").put({id:"recovery:"+copy.points[0].hash,value:new Blob(["bad"])});
  await new Promise(resolve=>tx.oncomplete=resolve);
  dbHandle.close();
  await assert.rejects(history.restorePoint(copy.points[0].id),/corrompu/);
  assert.equal((await history.restorePoint(last.points[0].id)).settings.revision,21);
});
test("CRC detects a changed byte even when the JSON remains valid",async()=>{
  const input=(await createStudioBackup([original],settings,"efs")).blob;
  const bytes=Buffer.from(await input.arrayBuffer());
  const i=bytes.indexOf("Original");
  assert.ok(i>0);bytes[i]=65;
  await assert.rejects(readStudioBackup(new Blob([bytes])),/valide/);
});
test("selective import does not overwrite existing ids",async()=>{
  const a={...data,media:[]};
  const b=createBlankProject("Added");
  await assert.rejects(mergeProjects(a,a,[original.id]),/déjà/);
  const merged=await mergeProjects(a,{...a,projects:[b,original]},[b.id]);
  assert.deepEqual(merged.projects.map(p=>p.name),["Original","Added"]);
});
test("synthetic v1 chapter-only legacy project and v8 preferences",async()=>{
  const old=structuredClone(original);
  old.chapters=old.volumes[0].chapters;
  delete old.volumes;
  old.chapters[0].pages[0].content="L’été";
  const result=await readStudioBackup(fixture({...manifest,formatVersion:1},{projects:[old]}));
  assert.equal(result.projects[0].volumes[0].chapters[0].pages[0].content,"L’été");
  const prefs=await readStudioBackup(fixture({...manifest,formatVersion:8},{...data,settings:{...settings,zoom:110}}));
  assert.equal(prefs.settings.zoom,110);
});

test("virtualized page count does not collapse, real pagination can decrease",async()=>{
  const {stablePageCount}=await vite.ssrLoadModule("/lib/document-engine.ts");
  assert.equal(stablePageCount(undefined,2,500),500);
  assert.equal(stablePageCount(499,2,500),499);
  assert.equal(stablePageCount(undefined,0,0),1);
});
test("French segments keep apostrophes, accents, nonbreaking spaces and line breaks",async()=>{
  const {analyzeFrenchProofingSegment}=await vite.ssrLoadModule("/lib/writing-proofing-analyzer.ts");
  for(const prefix of ["L’","d'","Après\u00a0","Étage\n","🖋️ — "]) {
    const text=prefix+"ascenceur !";
    const [issue]=analyzeFrenchProofingSegment({id:"s",text},{
      dictionary:{check:w=>w!=="ascenceur",suggest:()=>[" ascenseur","ascenseur ","ascenseur"]},
      personalWords:new Set(),maxSuggestions:4,budget:{remainingIssues:2,remainingSuggestionLookups:2}
    });
    assert.deepEqual(issue.replacements,["ascenseur"]);
    assert.equal(issue.start,prefix.length);
    assert.equal(text.slice(0,issue.start)+issue.replacements[0]+text.slice(issue.end),prefix+"ascenseur !");
  }
});
