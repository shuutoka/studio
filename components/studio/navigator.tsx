import {useEffect,useMemo,useState} from "react";
import {ArrowLeft,ArrowRight,Star,Search,X,House,Menu,BookOpen,HardDrive,PanelsTopLeft,NotebookPen,Users,Network,Folder} from "lucide-react";
import {Dialog,DialogContent,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import {useSidebar} from "@/components/ui/sidebar";
import {fold,places,type Place,type Trail} from "@/lib/navigation";
import type {StudioProject} from "@/lib/studio";

export function Navigator({projects,current,all,trail,go,close,toggle,action,focus}:{
 projects:StudioProject[];current:string;all:Place[];trail:Trail;
 go:(place:Place,index?:number,term?:string)=>void;close:(key:string)=>void;toggle:(key:string)=>void;
 action:(key:string)=>void;focus:boolean;
}){
 const [open,setOpen]=useState(false);
 const [query,setQuery]=useState("");
 const [cursor,setCursor]=useState(0);
 const {toggleSidebar,setOpenMobile}=useSidebar();
 const map=useMemo(()=>new Map(all.map(p=>[p.key,p])),[all]);
 const here=map.get(current);
 const find=(keys:string[])=>keys.flatMap(k=>map.get(k)??[]);
 const tabs=find(trail.tabs);
 const icons={writing:BookOpen,characters:Users,notes:NotebookPen,boards:Network,dashboard:Folder};
 const results=useMemo(()=>{
   if(!open)return [];
   const q=fold(query.trim());
   const sorted=[...new Set([...trail.favorites,...trail.recent,...all.map(p=>p.key)])];
   const index=q?new Map(places(projects,true).map(p=>[p.key,p])):map;
   return sorted.flatMap(key=>{
     const p=index.get(key);
     if(!p)return [];
     const match=fold(p.label+" "+p.group).includes(q);
     const offset=!match&&p.body?fold(p.body).indexOf(q):-1;
     return match||offset>=0?[{p,offset}]:[];
   }).slice(0,100);
 },[all,map,open,projects,query,trail]);
 function show(){setQuery("");setCursor(0);setOpen(true);}
 useEffect(()=>{
   function key(e:KeyboardEvent){
     if(document.querySelector('[role="dialog"][data-state="open"]'))return;
     if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){
       e.preventDefault();e.stopPropagation();show();
     }
   }
   window.addEventListener("keydown",key,true);
   return ()=>window.removeEventListener("keydown",key,true);
 },[]);
 useEffect(()=>{
   setOpenMobile(false);
   document.querySelector(".xp-tab[aria-current=page]")?.scrollIntoView({block:"nearest",inline:"nearest"});
 },[current,setOpenMobile]);
 function jump(direction:number){
   let i=trail.index+direction;
   while(i>=0&&i<trail.history.length&&!map.has(trail.history[i]))i+=direction;
   return i;
 }
 function choose(i:number){
   const result=results[i];if(!result)return;
   setOpen(false);go(result.p,undefined,result.offset>=0?query.trim():undefined);
 }
 return <>
 {!focus&&<nav aria-label="Onglets du Studio" className="xp-nav">
   {[-1,1].map(d=>{
     const i=jump(d),p=map.get(trail.history[i]);
     return <button key={d} disabled={!p} aria-label={d<0?"Précédent":"Suivant"} onClick={()=>p&&go(p,i)}>{d<0?<ArrowLeft/>:<ArrowRight/>}</button>;
   })}
   <select aria-label="Changer de projet" value={here?.project??""} onChange={e=>go(all.find(p=>p.project===e.target.value&&p.section==="dashboard")??all[0])}>
     <option value="">Tous les projets</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
   </select>
   <div className="xp-strip">{tabs.map(p=>{
     const Icon=p.section?icons[p.section]:PanelsTopLeft;
     return <div key={p.key} className="xp-tab" aria-current={current===p.key?"page":undefined} onContextMenu={e=>{e.preventDefault();toggle(p.key);}}>
      <button title={p.group+" · "+p.label} onClick={()=>go(p)}><Icon/><span className="truncate">{p.label}</span>{trail.favorites.includes(p.key)&&<Star fill="currentColor"/>}</button>
      <button aria-label={"Fermer "+p.label} onClick={()=>close(p.key)}><X/></button>
     </div>;
   })}</div>
   {here&&<button aria-label="Favori" aria-pressed={trail.favorites.includes(current)} onClick={()=>toggle(current)}><Star fill={trail.favorites.includes(current)?"currentColor":"none"}/></button>}
   <button className="xp-search" onClick={show} aria-label="Recherche globale"><Search/><span>Rechercher</span><kbd>Ctrl K</kbd></button>
 </nav>}
 {!focus&&<nav aria-label="Navigation tactile" className="xp-bottom">
  <button onClick={()=>go(all[0])}><House/>Accueil</button>
  <button onClick={show}><Search/>Chercher</button>
  <button onClick={()=>action("save")}><HardDrive/>Copies</button>
  <button onClick={toggleSidebar}><Menu/>Menu</button>
 </nav>}
 <Dialog open={open} onOpenChange={setOpen}><DialogContent className="xp-dialog sm:max-w-2xl">
   <DialogTitle>Recherche globale</DialogTitle><DialogDescription>Projets, volumes, fiches, notes et tableaux · ★ pour épingler</DialogDescription>
   <input autoFocus aria-label="Rechercher dans le Studio" className="xp-input" placeholder="Nom, passage du manuscrit, mot-clé…" value={query} onChange={e=>{setQuery(e.target.value);setCursor(0);}} onKeyDown={e=>{
    if(e.key==="Enter")choose(cursor);
    if(["ArrowDown","ArrowUp"].includes(e.key)){e.preventDefault();const n=Math.max(0,Math.min(results.length-1,cursor+(e.key==="ArrowDown"?1:-1)));setCursor(n);document.getElementById("xp-hit-"+n)?.scrollIntoView({block:"nearest"});}
   }}/>
   <div className="flex flex-wrap gap-2">{[["create","Créer un projet"],["save","Sauvegardes"],["settings","Préférences"],["app","Application"]].map(([id,label])=><button key={id} className="xp-chip" onClick={()=>{setOpen(false);action(id);}}>{label}</button>)}</div>
   <div className="max-h-[45dvh] overflow-y-auto">{!query&&<small>Favoris et récents, puis toutes les destinations</small>}
    {results.map(({p,offset},i)=><div id={"xp-hit-"+i} key={p.key} className="xp-result" data-active={cursor===i}>
     <button className="min-w-0 flex-1 text-left" onClick={()=>choose(i)}><strong>{p.label}</strong><small>{p.group} · {({writing:"Manuscrit",notes:"Notes",boards:"Tableaux",characters:"Personnages",dashboard:"Projet"})[p.section??"dashboard"]}</small>
     {offset>=0&&<p className="truncate text-xs">{p.body?.slice(Math.max(0,offset-22),offset+65)}</p>}</button>
     <button aria-label={"Favori "+p.label} onClick={()=>toggle(p.key)}><Star fill={trail.favorites.includes(p.key)?"currentColor":"none"}/></button>
    </div>)}
    {!results.length&&<p>Aucun résultat.</p>}
   </div>
 </DialogContent></Dialog></>;
}
