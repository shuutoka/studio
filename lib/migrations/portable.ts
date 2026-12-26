import { normalizeProject, type StudioProject } from "../studio";

export function migratePortable(raw:unknown[], version:number, report:string[]){
  if(!Number.isInteger(version)||version<1||version>15)throw new Error("Version de sauvegarde incompatible.");
  const output:StudioProject[]=[];
  for(const entry of raw){
    if(!entry||typeof entry!=="object")throw new Error("Projet illisible.");
    const input=structuredClone(entry) as Partial<StudioProject> & {chapters?:StudioProject["volumes"][number]["chapters"]};
    if(!input.volumes?.length && input.chapters?.length && version<14){
      Object.assign(input,{volumes:[{title:"Volume 1",chapters:input.chapters}]});
      report.push("Chapitres historiques regroupés en un volume.");
    }
    if(!Array.isArray(input.volumes)||!input.volumes.length)throw new Error("Aucun volume lisible : conservez le fichier original.");
    for(const v of input.volumes){
      if(v.documentEngine && !["superdoc","legacy-html"].includes(v.documentEngine))
        throw new Error("Moteur documentaire inconnu. Import annulé.");
      if(!v.documentEngine && version<14) v.documentEngine="legacy-html";
    }
    const p=normalizeProject(input);
    if(version<15)report.push(p.name+' : format '+version+' → 15, '+p.boards.length+' tableaux, '+p.notes.length+' notes, '+p.characters.length+' personnages.');
    for(const field of ["characters","volumes","boards","notes","goals","boardFolders","customFonts"] as const){
      if(input[field]!=null&&(!Array.isArray(input[field])||input[field]?.length!==p[field].length))
        throw new Error(p.name+" : conversion incomplète ("+field+"). Original intact.");
    }
    for(const [i,v] of p.volumes.entries()){
      const source=input.volumes[i];
      if((source.documentDrawings?.length??0)!==v.documentDrawings.length ||
         (source.chapters?.length??0)>v.chapters.length)
        throw new Error("Éléments du manuscrit non convertibles : "+v.title);
    }
    const unknown=Object.keys(input).filter(k=>!(k in p));
    if(unknown.length) report.push(p.name+" : champs non repris ("+unknown.join(", ")+"). Gardez l’original.");
    if(p.volumes.some(v=>v.documentEngine==="legacy-html"))report.push(p.name+" : HTML historique, conversion DOCX à l’ouverture.");
    output.push(p);
  }
  return output;
}

// ZIP central directory, standard single-disk archives only.
const crcTable=Uint32Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);
  return n;
});
export function verifyZip(bytes:Uint8Array, entries:Record<string,Uint8Array>){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u32=(i:number)=>view.getUint32(i,true);
  const u16=(i:number)=>view.getUint16(i,true);
  let e=bytes.length-22;
  while(e>=0&&e>=bytes.length-65557&&(u32(e)!==0x06054b50||e+22+u16(e+20)!==bytes.length))e--;
  if(e<0||u32(e)!==0x06054b50||u16(e+10)!==Object.keys(entries).length)throw new Error("Index ZIP invalide");
  let offset=u32(e+16);
  for(let n=0;n<u16(e+10);n++){
    if(u32(offset)!==0x02014b50)throw new Error("Entrée ZIP invalide");
    const length=u16(offset+28);
    const name=new TextDecoder().decode(bytes.subarray(offset+46,offset+46+length));
    const data=entries[name];
    if(!data||data.length!==u32(offset+24))throw new Error("Taille invalide : "+name);
    let crc=0xffffffff;
    for(const byte of data)crc=(crc>>>8)^crcTable[(crc^byte)&255];
    if(((~crc)>>>0)!==u32(offset+16))throw new Error("CRC invalide : "+name);
    offset+=46+length+u16(offset+30)+u16(offset+32);
  }
}
