import type {StudioProject} from "./studio";
export type Place={key:string;label:string;group:string;project?:string;section?: "writing"|"boards"|"notes"|"characters"|"dashboard";item?:string;global?: "home"|"media"|"library"|"settings"|"legal";body?:string};
export type Trail={tabs:string[];recent:string[];favorites:string[];history:string[];index:number};
export const initialTrail:Trail={tabs:[],recent:[],favorites:[],history:[],index:-1};
export function visit(state:Trail,key:string,index?:number):Trail{
  const path=state.history.slice(0,state.index+1);
  const history=index!==undefined?state.history:(path.at(-1)===key?path:[...path,key]).slice(-60);
  return {...state,history,index:index??history.length-1,
    recent:[key,...state.recent.filter(x=>x!==key)].slice(0,20),
    tabs:key==="home"||state.tabs.includes(key)?state.tabs:[...state.tabs,key]};
}
export function places(projects:StudioProject[],full=false){
  const all:Place[]=[];
  for(const [global,label] of Object.entries({home:"Accueil",library:"Bibliothèque générale",media:"Visionneuse",settings:"Paramètres",legal:"Informations légales"}))
    all.push({key:global,global:global as Place["global"],label,group:"Studio"});
  for(const p of projects){
    const add=(section:Place["section"],label:string,item?:string,body?:string)=>{
      all.push({key:JSON.stringify([p.id,section,item]),project:p.id,section,item,label:label||"Sans titre",group:p.name,body:full?body:undefined});
    };
    add("dashboard",p.name,undefined,p.description);
    for(const v of p.volumes)add("writing",v.title,v.id,v.documentText);
    for(const c of p.characters)add("characters",c.name,c.id,full?[c.tags.join(" "),c.notes,c.description,c.role,JSON.stringify(p.universe?.cards[c.id]??{})].join(" "):"");
    for(const n of p.notes)add("notes",n.title,n.id,full?n.content+" "+JSON.stringify(p.universe?.cards[n.id]??{}):"");
    for(const b of p.boards)add("boards",b.name,b.id,full?[...b.nodes.map(n=>n.title+" "+n.text),...(b.timeline?.events??[]).map(e=>e.title+" "+e.detail+" "+e.category)].join(" "):"");
    for(const [kind,label] of [["notes","Carnet"],["characters","Fiches"],["boards","Tous les tableaux"]] as const)add(kind,label);
  }
  return all;
}
export function readTrail():Trail{
  try{
    const t=JSON.parse(localStorage.getItem("efs:tabs:1")??"null");
    if(t&&["history","tabs","favorites","recent"].every(k=>Array.isArray(t[k])&&t[k].every((v:unknown)=>typeof v==="string"))&&Number.isInteger(t.index))return t;
  }catch{}
  return initialTrail;
}
export const fold=(s:string)=>s.toLocaleLowerCase("fr").normalize("NFD").replace(/\p{M}/gu,"");
