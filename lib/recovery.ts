import {normalizeProject} from "./studio";
import { openDatabase } from "./studio-db";
import { checkResources, type StudioBackup } from "./project-file";

export async function hash(bytes: Uint8Array) {
  const digest = await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(digest), b=>b.toString(16).padStart(2,"0")).join("");
}

type Entry = { id:string; date:number; label:string; auto:boolean; hash:string; blobs:string[] };
type Index = { id:string; points:Entry[]; last?:string; external?:number };
const INDEX="recovery-index-v1";
const initial=():Index=>({id:INDEX,points:[]});
const key=(digest:string)=>"recovery:"+digest;

async function read<T>(id:string):Promise<T|undefined> {
  const db=await openDatabase();
  try {
    return await new Promise<T|undefined>((resolve,reject)=>{
      const req=db.transaction("settings").objectStore("settings").get(id);
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
  } finally { db.close(); }
}

export async function recoveryStatus(){
  const index=await read<Index>(INDEX) ?? initial();
  return {...index, local:(await read<{value:number}>("local-time"))?.value};
}

// Hashing and validation happen before this transaction. Index, payloads and
// garbage collection commit together, even under quota pressure.
async function update(change:(index:Index)=>Map<string,Blob>|void){
  const db=await openDatabase();
  try {
    return await new Promise<Index>((resolve,reject)=>{
      const tx=db.transaction("settings","readwrite");
      const store=tx.objectStore("settings");
      const req=store.get(INDEX);
      tx.onabort=()=>reject(tx.error ?? new Error("Historique non enregistré."));
      req.onsuccess=()=>{
        try {
          const index:Index=req.result ?? initial();
          const before=new Set(index.points.flatMap(p=>p.blobs));
          const incoming=change(index);
          const after=new Set(index.points.flatMap(p=>p.blobs));
          for(const digest of before) if(!after.has(digest))store.delete(key(digest));
          incoming?.forEach((value,k)=>{
            if(!before.has(k)&&after.has(k))store.put({id:key(k),value});
          });
          store.put(index);
          tx.oncomplete=()=>resolve(index);
        } catch(e){tx.abort();reject(e);}
      };
    });
  } finally {db.close();}
}

export function recordDownload(){
  return update(index=>{index.external=Date.now();});
}

export async function checkpoint(data:StudioBackup,label:string,auto=false){
  checkResources(data);
  const items=[];
  const files=new Map<string,Blob>();
  for(const {blob,...info} of data.media){
    const digest=await hash(new Uint8Array(await blob.arrayBuffer()));
    items.push({...info,digest});
    files.set(digest,blob);
  }
  const bytes=new TextEncoder().encode(JSON.stringify({projects:data.projects,settings:data.settings,media:items}));
  const digest=await hash(bytes);
  files.set(digest,new Blob([bytes]));
  return update(index=>{
    if(auto && index.last===digest)return;
    const point={id:crypto.randomUUID(),date:Date.now(),label,auto,hash:digest,blobs:[...files.keys()]};
    let count=0;
    index.points=[point,...index.points].filter(p=>!p.auto||++count<=10);
    index.last=digest;
    return files;
  });
}

export function managePoint(id:string,duplicate:boolean){
  return update(index=>{
    const point=index.points.find(p=>p.id===id);
    if(!point)throw new Error("Point introuvable.");
    if(duplicate)index.points.unshift({...point,id:crypto.randomUUID(),date:Date.now(),label:"Copie · "+point.label,auto:false});
    else {
      index.points=index.points.filter(p=>p.id!==id);
      if(index.last===point.hash)index.last=undefined;
    }
  });
}

async function verified(digest:string){
  const blob=(await read<{value:Blob}>(key(digest)))?.value;
  if(!blob || await hash(new Uint8Array(await blob.arrayBuffer()))!==digest)
    throw new Error("Point incomplet ou corrompu. Essayez une autre date.");
  return blob;
}

export async function restorePoint(id:string):Promise<StudioBackup>{
  const point=(await recoveryStatus()).points.find(p=>p.id===id);
  if(!point)throw new Error("Point introuvable.");
  const data=JSON.parse(await (await verified(point.hash)).text());
  const media=[];
  for(const {digest,...info} of data.media){
    const blob=await verified(digest);
    media.push({...info,blob:blob.slice(0,blob.size,info.mimeType)});
  }
  return checkResources({...data,projects:data.projects.map(normalizeProject),media});
}
