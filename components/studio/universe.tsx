import {createContext,useContext,useState,useEffect,useMemo} from "react";
import {createId,getProjectStats,getWritingDocumentStats,type StudioProject as Project,type StudioGoal} from "@/lib/studio";
import {assets,card,entities,relations,universe,type Entity,type Card,type Target} from "@/lib/universe";
import {MediaPreview} from "./media-preview";
import {loadMedia} from "@/lib/studio-db";
import {hash} from "@/lib/recovery";
import {toast} from "sonner";
type Update=(fn:(d:Project)=>void)=>void;
export const StudioLinks=createContext<{p:Project;update:Update;open:(e:Entity)=>void;projects:Project[];transfer:(id:string,target:string)=>void;upload:(files:File[])=>Promise<string[]>} | null>(null);
export function Links({id}:{id:string}){
 const {p,open,update}=useContext(StudioLinks)!;
 const [q,Q]=useState("");
 const items=useMemo(()=>entities(p),[p]);
 const linked=relations(p,id);
 return <details className="cu cu-box"><summary>Références · {linked.length}</summary>
 <div className="cu-actions">
 {linked.map(v=>{
 const item=items.find(a=>a.id===v);
 return <div key={v}><button disabled={!item?.section} onClick={()=>item&&open(item)}>{item?item.type+" · "+item.name:"Référence absente · "+v}</button>
 {p.universe?.links.some(a=>a.includes(id)&&a.includes(v))&&<button aria-label="Délier" onClick={()=>update(d=>{const u=universe(d);u.links=u.links.filter(a=>!(a.includes(id)&&a.includes(v)))})}>×</button>}
 {item?.type==="Image"&&<MediaPreview mediaId={v} alt={item.name} className="size-16"/>}</div>
 })}
 <input placeholder="Filtrer les références" value={q} onChange={ev=>Q(ev.target.value)}/>
 <select aria-label="Ajouter une référence" value="" onChange={ev=>{const v=ev.target.value;update(d=>universe(d).links.push([id,v]))}}>
 <option value="" disabled>+ Associer…</option>{items.filter(i=>i.id!==id&&!linked.includes(i.id)&&(i.name+i.type).toLowerCase().includes(q.toLowerCase())).map(i=><option key={i.id} value={i.id}>{i.type} · {i.name}</option>)}</select></div></details>
}
const categories=["Note","Lieu","Pays","Royaume","Organisation","Faction","Espèce","Créature","Objet","Technologie","Religion","Magie","Événement historique","Culture","Libre"];
export function Metadata({id,person=false,resource=false}:{id:string;person?:boolean;resource?:boolean}){
 const {p,update,projects,transfer,open}=useContext(StudioLinks)!;
 const meta=p.universe?.cards[id]??{};
 const change=(value:Card)=>update(d=>Object.assign(card(d,id),value));
 const folders=[...new Set(Object.values(p.universe?.cards??{}).map(v=>v.folder).filter(Boolean))];
 function duplicate(){
  const key=createId(person?"character":"note");
  update(d=>{
   if(person){const c=d.characters.find(a=>a.id===id)!;d.characters.push({...structuredClone(c),id:key,name:c.name+" · copie"})}
   else{const n=d.notes.find(a=>a.id===id)!;d.notes.push({...n,id:key,title:n.title+" · copie"})}
   const u=universe(d);u.cards[key]=structuredClone(meta);
   u.links.push(...u.links.filter(a=>a.includes(id)).map(([a,b]):[string,string]=>[a===id?key:a,b===id?key:b]))
  });open({id:key,name:"",type:"",section:person?"characters":"notes"})
 }
 return <div className="cu"><details className="cu-box"><summary>{person?"Identité et évolution":resource?"Classement":"Fiche encyclopédique"} · {meta.folder||"Racine"} {meta.favorite?"★":""}</summary>
 <div className="cu-actions">
 {!person&&!resource&&<><input aria-label="Type de fiche" list="cu-types" placeholder="Type de fiche" value={meta.category??""} onChange={ev=>change({category:ev.target.value})}/><datalist id="cu-types">{categories.map(a=><option key={a}>{a}</option>)}</datalist></>}
 <input placeholder={resource?"Nom de l’image":"Alias et surnoms"} value={meta.aliases??""} onChange={ev=>change({aliases:ev.target.value})}/>
 <input list={"folders"+id} placeholder="Dossier / Sous-dossier" value={meta.folder??""} onChange={ev=>change({folder:ev.target.value})}/><datalist id={"folders"+id}>{folders.map(a=><option key={a}>{a}</option>)}</datalist>
 <input placeholder="Tags séparés par des virgules" value={meta.tags??""} onChange={ev=>change({tags:ev.target.value})}/>
 <label>Ordre <input type="number" value={meta.rank??0} onChange={ev=>change({rank:+ev.target.value})}/></label>
 <button aria-pressed={!!meta.favorite} onClick={()=>change({favorite:!meta.favorite})}>★ Favori</button>
 {!resource&&<button onClick={duplicate}>Dupliquer</button>}
 </div>
 <textarea placeholder="Champs personnalisés · un libellé et sa valeur par ligne" value={meta.fields??""} onChange={ev=>change({fields:ev.target.value})}/>
 <div className="cu-actions"><button onClick={()=>{const name=prompt("Nom du modèle");if(name)update(d=>universe(d).templates.push({name,category:meta.category??"",fields:meta.fields??""}))}}>Créer un modèle</button>
 {p.universe?.templates.map((v,i)=><button key={i} onClick={()=>change({fields:[meta.fields,v.fields].filter(Boolean).join("\n"),category:v.category})}>+ {v.name}</button>)}</div>
 {person&&<>
 <div className="cu-actions">{(["birth","death"] as const).map(k=><label key={k}>{k==="birth"?"Naissance":"Décès"} (année)<input type="number" defaultValue={meta[k]??""} onBlur={ev=>change({[k]:ev.target.value===""?undefined:+ev.target.value})}/></label>)}
 <button aria-pressed={!!meta.exception} onClick={()=>change({exception:!meta.exception})}>Exception temporelle</button>
 <select value="" onChange={ev=>transfer(id,ev.target.value)}><option value="" disabled>Copier vers un projet…</option>{projects.filter(v=>v.id!==p.id).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select>
 <button onClick={()=>change({states:[...meta.states??[],{id:createId("state"),period:"",name:"Nouvel état",detail:"",image:""}]})}>+ État</button></div>
 {meta.states?.map(v=><div key={v.id} className="cu-box">{(["name","period","detail","image"] as const).map(k=>{
 const set=(s:string)=>change({states:meta.states?.map(a=>a.id===v.id?{...a,[k]:s}:a)});
 return k==="image"?<select key={k} value={v.image} onChange={ev=>set(ev.target.value)}><option value="">Illustration / tenue</option>{assets(p).map(a=><option key={a} value={a}>{p.universe?.cards[a]?.aliases||a}</option>)}</select>:k==="detail"?<textarea key={k} placeholder="Apparence, psychologie, statut, relations…" value={v.detail} onChange={ev=>set(ev.target.value)}/>:<input key={k} placeholder={k==="name"?"Nom de l’état":"Époque / volume"} value={v[k]} onChange={ev=>set(ev.target.value)}/>
 })}{v.image&&<MediaPreview mediaId={v.image} alt={v.name} className="size-20"/>}
 <button onClick={()=>{if(confirm("Retirer cet état ?"))change({states:meta.states?.filter(a=>a.id!==v.id)})}}>Retirer</button></div>)}</>}
 </details><Links id={id}/></div>
}
export function Directory({person=false}:{person?:boolean}){
 const {p,open}=useContext(StudioLinks)!;
 const [q,Q]=useState(""),[folder,F]=useState(""),[type,T]=useState("");
 const entries=entities(p).filter(v=>v.section===(person?"characters":"notes")).map(v=>({...v,...p.universe?.cards[v.id]}));
 const paths=new Set<string>();
 for(const v of entries){const parts=v.folder?.split("/").map(s=>s.trim())??[];parts.forEach((_,i)=>paths.add(parts.slice(0,i+1).join("/")))}
 return <details className="cu cu-box"><summary>Répertoire · {entries.length} fiches</summary><div className="cu-actions">
 <input placeholder="Nom, alias, champ, tag…" value={q} onChange={ev=>Q(ev.target.value)}/>
 <select value={folder} onChange={ev=>F(ev.target.value)}><option value="">Tous les dossiers</option>{[...paths].sort().map(v=><option key={v}>{v}</option>)}</select>
 <select value={type} onChange={ev=>T(ev.target.value)}><option value="">Tous les types</option>{[...new Set(entries.map(v=>v.type))].map(v=><option key={v}>{v}</option>)}</select></div>
 <div className="cu-actions">{entries.filter(v=>(!type||type===v.type)&&(!folder||((v.folder??"").split("/").map(s=>s.trim()).join("/")+"/").startsWith(folder+"/"))&&JSON.stringify(v).toLowerCase().includes(q.toLowerCase())).sort((a,b)=>Number(!!b.favorite)-Number(!!a.favorite)||(a.rank??0)-(b.rank??0)).map(v=><button key={v.id} onClick={()=>open(v)}>{v.favorite?"★ ":""}{v.type} · {v.name}</button>)}</div></details>
}
export function RichNote({text}:{text:string}){
 return <details className="cu cu-box"><summary>Aperçu enrichi · **gras**, *italique*, # titre</summary>
 {text.split("\n").map((line,i)=>line.startsWith("# ")?<h2 key={i}>{line.slice(2)}</h2>:<p key={i}>{line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/).map((s,k)=>s.startsWith("**")?<b key={k}>{s.slice(2,-2)}</b>:s.startsWith("*")?<i key={k}>{s.slice(1,-1)}</i>:s)}</p>)}</details>
}
export function Resources(){
 const {p,upload,update}=useContext(StudioLinks)!;
 const [q,Q]=useState(""),[files,F]=useState<{id:string;size:number;digest:string;name:string}[]>([]),[dup,D]=useState(false);
 const key=JSON.stringify(assets(p));
 useEffect(()=>{
  let live=true;
  async function run(){
   const data=[];
   for(const id of JSON.parse(key)){
    if(!live)return;const m=await loadMedia(id);
    if(m)data.push({id,size:m.blob.size,digest:await hash(new Uint8Array(await m.blob.arrayBuffer())),name:m.name});
   }
   if(live)F(data)
  }
  void run().catch(()=>toast.error("Analyse des images interrompue."));return()=>{live=false}
 },[key]);
 const seen=new Set<string>(),duplicates=new Set<string>();
 for(const file of files){if(seen.has(file.digest))duplicates.add(file.digest);seen.add(file.digest)}
 return <details className="cu cu-box"><summary>Ressources · {files.length} images · {(files.reduce((t,v)=>t+v.size,0)/1048576).toFixed(2)} Mo</summary>
 <div className="cu-actions"><input placeholder="Nom, dossier, tags" value={q} onChange={ev=>Q(ev.target.value)}/>
 <button aria-pressed={dup} onClick={()=>D(!dup)}>Doublons</button>
 <input type="file" multiple accept="image/*" onChange={async ev=>{const files=Array.from(ev.target.files??[]);const ids=await upload(files);update(d=>{const u=universe(d);u.assets=[...new Set([...u.assets,...ids])];ids.forEach((v,i)=>{card(d,v).aliases??=files[i].name})})}}/></div>
 <div className="cu-cards">{files.filter(f=>(!dup||duplicates.has(f.digest))&&(f.name+JSON.stringify(p.universe?.cards[f.id]??{})).toLowerCase().includes(q.toLowerCase())).map(v=><article key={v.id}>
 <MediaPreview mediaId={v.id} alt={v.name} className="h-28 w-full" expandable/>{v.name} · {Math.ceil(v.size/1024)} Ko {duplicates.has(v.digest)?" · doublon":""}<Metadata id={v.id} resource/></article>)}</div></details>
}
export function GoalProgress({goal}:{goal:StudioGoal}){
 const {p,update}=useContext(StudioLinks)!;
 const a=goal.target??{unit:"personnalisé",amount:1,value:0,subject:"",stage:"Planification"};
 const volume=p.volumes.find(v=>v.id===a.subject),stats=volume?{...getWritingDocumentStats(volume),chapters:volume.chapters.length}:getProjectStats(p);
 const manual=!!a.subject&&!volume||a.unit==="personnalisé";
 const value=manual?a.value:a.unit==="mots"?stats.words:a.unit==="pages"?stats.pages:stats.chapters;
 function edit(v:Partial<Target>){update(d=>{d.goals.find(g=>g.id===goal.id)!.target={...a,...v}})}
 return <details className="cu cu-box"><summary>{a.stage} · {value} / {a.amount} {a.unit}</summary>
 <progress value={Math.min(value,a.amount)} max={a.amount}/>
 <select value={a.subject} onChange={ev=>edit({subject:ev.target.value})}><option value="">Projet</option>{entities(p).map(v=><option key={v.id} value={v.id}>{v.type} · {v.name}</option>)}</select>
 <select value={a.unit} onChange={ev=>edit({unit:ev.target.value})}>{["mots","pages","chapitres","personnalisé"].map(v=><option key={v}>{v}</option>)}</select>
 <input list="stages" value={a.stage} onChange={ev=>edit({stage:ev.target.value})}/><datalist id="stages">{["Planification","Rédaction","Relecture","Correction","Finalisation"].map(v=><option key={v}>{v}</option>)}</datalist>
 <label>Cible<input type="number" min={1} value={a.amount} onChange={ev=>edit({amount:Math.max(1,+ev.target.value)})}/></label>
 {manual&&<label>Réalisé<input type="number" value={a.value} onChange={ev=>edit({value:+ev.target.value})}/></label>}</details>
}
