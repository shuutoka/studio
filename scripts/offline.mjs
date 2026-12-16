import sharp from "sharp";
import {createHash} from "node:crypto";
import {readdir,readFile,writeFile} from "node:fs/promises";
import {join} from "node:path";

const root="dist/client";
const pkg=JSON.parse(await readFile("package.json","utf8"));
const release={version:pkg.version,name:"Studio Experience",published:"2026-12-16",schema:14,
  changes:["Onglets, favoris et recherche globale","Signets et comparaison des volumes","Interface tactile, partage et accès sans réseau"]};
// Build asset: center the original app icon inside the adaptive safe area.
await sharp("public/icon-512.png").resize(288,288).flatten({background:"#311b24"})
  .extend({top:112,bottom:112,left:112,right:112,background:"#311b24"}).png().toFile(join(root,"maskable-512.png"));
const files={};
const digest=data=>createHash("sha256").update(data).digest("hex");
for(const path of (await readdir(root,{recursive:true,withFileTypes:true})).filter(f=>f.isFile())){
  const filename=join(path.parentPath,path.name);
  const rel=filename.slice(root.length+1).replaceAll("\\","/");
  if(rel.startsWith(".")||rel.startsWith("_")||["version.json","sw.js","404.html"].includes(rel))continue;
  files[rel]=digest(await readFile(filename));
}
for(const key of ["index.html","proofing/fr.aff","proofing/fr.dic","manifest.webmanifest","maskable-512.png"])
 if(!files[key])throw Error("Fichier indispensable absent : "+key);
const worker=await readFile("public/sw.js","utf8");
const id=digest(worker+JSON.stringify(files)+JSON.stringify(release)).slice(0,20);
await writeFile(join(root,"version.json"),JSON.stringify({...release,id}));
await writeFile(join(root,"sw.js"),worker.replace("/*BUILD*/null",JSON.stringify({id,files,release})));
console.log("Studio hors ligne",id,Object.keys(files).length,"ressources");
