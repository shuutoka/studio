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
  for(const [m,d] of [[{formatVersion:15},data],[{projectCount:2},data],[{},{}],
    [{media:[{path:"missing"}]},data],[{},{projects:[original,original]}],
    [{},{projects:[{...original,schemaVersion:99}]}]]) {
    await assert.rejects(readStudioBackup(fixture({...manifest,...m},d)));
  }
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
