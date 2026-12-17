import type {StudioProject,StudioBoardNode,StudioBoardEdge} from "./studio";
export const kinds={free:"Tableau libre",mind:"Carte mentale",tree:"Arbre narratif",relationship:"Relations",family:"Généalogie",org:"Organigramme",flow:"Flux",mood:"Moodboard",plan:"Planning narratif",timeline:"Chronologie"};
export type Kind=keyof typeof kinds;
export type Shape={form?:"rectangle"|"ellipse"|"losange"|"zone"|"annotation"|"trait";points?:number[][];locked?:boolean;angle?:number;layer?:string;group?:string;size?:number;ink?:string};
export type Route={line?:"droite"|"courbe"|"angle";direction?:"aller"|"deux"|"aucune";weight?:number;dashed?:boolean};
export type Card={folder?:string;tags?:string;category?:string;aliases?:string;fields?:string;favorite?:boolean;rank?:number;birth?:number;death?:number;exception?:boolean;states?:{id:string;name:string;detail:string;period:string;image:string}[]};
export type Calendar={mode:"Grégorien"|"Années"|"Fictif";months:string;unit:string;origin:number;eras:string;hours:number};
export type Moment={id:string;title:string;start:number|null;end:number|null;track:string;category:string;color:string;approx:boolean;order:number;detail:string};
export type Timeline={tracks:{id:string;title:string;color:string;hidden:boolean}[];events:Moment[];calendar:Calendar;check:boolean};
export type Target={unit:string;amount:number;value:number;subject:string;stage:string};
export type World={cards:Record<string,Card>;links:[string,string][];assets:string[];templates:{name:string;category:string;fields:string}[]};
export const world=():World=>({cards:{},links:[],assets:[],templates:[]});
export function universe(p:StudioProject){return p.universe??=world()}
export function card(p:StudioProject,id:string){return universe(p).cards[id]??={}}
export type Entity={id:string;name:string;type:string;section?:"boards"|"writing"|"characters"|"notes";item?:string};
export function entities(p:StudioProject):Entity[]{
 const out:Entity[]=[];
 for(const c of p.characters)out.push({id:c.id,name:c.name,type:"Personnage",section:"characters"});
 for(const n of p.notes)out.push({id:n.id,name:n.title,type:p.universe?.cards[n.id]?.category||"Note",section:"notes"});
 for(const v of p.volumes){
  out.push({id:v.id,name:v.title,type:"Volume",section:"writing"});
  for(const c of v.chapters)out.push({id:c.id,name:v.title+" · "+c.title,type:"Chapitre",section:"writing",item:v.id});
 }
 for(const b of p.boards){
  out.push({id:b.id,name:b.name,type:kinds[b.type],section:"boards"});
  for(const e of b.timeline?.events??[])out.push({id:e.id,name:e.title,type:"Événement",section:"boards",item:b.id});
 }
 for(const id of assets(p))out.push({id,name:p.universe?.cards[id]?.aliases||id,type:"Image"});
 return out;
}
export function assets(p:StudioProject){
 return [...new Set([...(p.universe?.assets??[]),p.bannerMediaId,...p.characters.flatMap(c=>[...c.imageIds,...c.outfits.flatMap(o=>o.imageIds)]),...p.boards.flatMap(b=>[b.bannerMediaId,...b.nodes.map(n=>n.imageId)]),...Object.values(p.universe?.cards??{}).flatMap(c=>c.states?.map(s=>s.image)??[])].filter((x):x is string=>!!x))];
}
export function relations(p:StudioProject,id:string){
 const ids=new Set<string>();
 const add=(a:string,b:string)=>{if(a===id)ids.add(b);if(b===id)ids.add(a)};
 for(const [a,b] of p.universe?.links??[])add(a,b);
 for(const c of p.characters){
  for(const r of c.relations)add(c.id,r.targetCharacterId);
  for(const i of [...c.imageIds,...c.outfits.flatMap(o=>o.imageIds)])add(c.id,i);
 }
 for(const b of p.boards){
  for(const n of b.nodes)for(const i of [n.characterId,...n.characterIds,n.imageId])if(i)add(b.id,i);
  for(const e of b.timeline?.events??[])add(b.id,e.id);
 }
 return [...ids];
}
export type Node=StudioBoardNode;
export type Edge=StudioBoardEdge;

export function validateWorld(p:Partial<StudioProject>){
 const fail=()=>{throw Error("Données Creative Universe invalides : "+p.name+". Import annulé, original intact.")};
 const u=p.universe;
 if(u){
  if(!Array.isArray(u.links)||!Array.isArray(u.templates)||!Array.isArray(u.assets)||!u.cards||typeof u.cards!=="object")fail();
  if(u.links.some(a=>!Array.isArray(a)||a.length!==2||a.some(k=>typeof k!=="string"))||u.assets.some(k=>typeof k!=="string"))fail();
  for(const a of Object.values(u.cards))if(!a||typeof a!=="object"||a.states&&!Array.isArray(a.states)||a.folder!==undefined&&typeof a.folder!=="string")fail()
 }
 const ids=new Set<string>();
 for(const o of [...p.characters??[],...p.notes??[],...p.boards??[],...p.volumes??[],...p.boards?.flatMap(b=>b.timeline?.events??[])??[]]){
  if(o.id&&ids.has(o.id)||["__proto__","constructor","prototype"].includes(o.id))fail();
  if(o.id)ids.add(o.id)
 }
 for(const b of p.boards??[]){
  const t=b.timeline;
  if(t){
   const c=t.calendar;
   if(!c||!["Grégorien","Années","Fictif"].includes(c.mode)||!Number.isInteger(c.hours)||c.hours<1||c.hours>10000||!Number.isFinite(c.origin)||typeof c.eras!=="string")fail();
   if(c.mode==="Fictif")for(const part of c.months.split(",")){const [name,n]=part.split(":");if(!name||!Number.isInteger(+n)||+n<1||+n>100000)fail()}
   if(!Array.isArray(t.tracks)||!t.tracks.length||!Array.isArray(t.events)||t.events.some(e=>!e.id||!t.tracks.some(a=>a.id===e.track)||[e.start,e.end].some(n=>n!==null&&!Number.isFinite(n))))fail();
  }
  if(b.hidden&&!Array.isArray(b.hidden)||b.nodes?.some(n=>n.points&&!Array.isArray(n.points)))fail()
 }
}
