import {Links} from "./universe";
import {TimeView} from "./timeline";
import {useState,useRef,useEffect,type PointerEvent} from "react";
import {toast} from "sonner";
import {createId,createEmptyBoard,type StudioBoard as Board,type StudioProject as Project,type StudioMedia} from "@/lib/studio";
import {kinds,type Kind,type Node,type Edge,assets} from "@/lib/universe";
import {bounds,path,layout,anchors,zoomAt} from "@/lib/graph";
import {loadMedia} from "@/lib/studio-db";
import {downloadBlob} from "@/lib/project-file";
import {BoardsWorkspace} from "./boards-workspace";
type Props={project:Project;updateProject:(fn:(p:Project)=>void)=>void;activeBoardId:string|null;setActiveBoardId:(id:string|null)=>void;uploadMedia:(files:File[],kind:StudioMedia["kind"])=>Promise<string[]>;onOpenCharacter:(id:string)=>void};
const id=()=>createId("cu");
const opt=(a:string[])=>a.map(v=><option key={v}>{v}</option>);
export function Workshop(props:Props){
 const {project:p,updateProject:update,setActiveBoardId:open}=props;
 const b=p.boards.find(b=>b.id===props.activeBoardId);
 const [q,Q]=useState(""),[legacy,L]=useState(false);
 if(legacy)return <div className="flex flex-1 min-w-0 flex-col"><button onClick={()=>L(false)}>Retour à l’atelier</button><BoardsWorkspace {...props}/></div>;
 function create(type:Kind){
  const next=createEmptyBoard(kinds[type],type,p.boards.length);
  update(d=>d.boards.push(next));open(next.id)
 }
 if(b)return <Atelier {...props} board={b} legacy={()=>L(true)}/>;
 return <section className="cu cu-home"><h1>Atelier graphique</h1><p>Créer un tableau</p>
  <div className="cu-cards">{(Object.keys(kinds) as Kind[]).map(k=><button key={k} onClick={()=>create(k)}>{kinds[k]}</button>)}</div>
  <div className="cu-bar"><input placeholder="Rechercher un tableau" value={q} onChange={e=>Q(e.target.value)}/>
  <button onClick={()=>{const name=prompt("Nom du dossier");if(name)update(d=>d.boardFolders.push({name,id:id(),order:d.boardFolders.length}))}}>+ Dossier</button></div>
  {[{id:null,name:"Sans dossier"},...p.boardFolders].map(f=><section key={String(f.id)}><h2>{f.name}</h2><div className="cu-cards">{p.boards.filter(t=>(p.boardFolders.some(f=>f.id===t.folderId)?t.folderId:null)===f.id&&t.name.toLowerCase().includes(q.toLowerCase())).map(t=>
  <article key={t.id} style={{borderTop:"3px solid "+t.cardColor}}><button onClick={()=>open(t.id)}>{t.name}</button><small>{kinds[t.type]} · {t.timeline?.events.length??t.nodes.length}</small>
  <select aria-label="Dossier" value={t.folderId??""} onChange={e=>update(d=>{d.boards.find(v=>v.id===t.id)!.folderId=e.target.value||null})}><option value="">Sans dossier</option>{p.boardFolders.map(v=><option value={v.id} key={v.id}>{v.name}</option>)}</select>
  <button onClick={()=>{
   const copy=structuredClone(t);copy.id=id();copy.name+=" · copie";copy.history=[];
   const links=p.universe?.links??[],remap=new Map<string,string>([[t.id,copy.id]]);
   for(const e of copy.timeline?.events??[]){const key=e.id;e.id=id();remap.set(key,e.id)}
   update(d=>{d.boards.push(copy);for(const [a,b] of links)if(remap.has(a)||remap.has(b))d.universe?.links.push([remap.get(a)??a,remap.get(b)??b])});
  }}>Dupliquer</button>
  <button onClick={()=>{if(confirm("Supprimer "+t.name+" et son contenu ?"))update(d=>{d.boards=d.boards.filter(x=>x.id!==t.id)})}}>Supprimer</button></article>)}</div></section>)}
 </section>
}
function Atelier({board:b,project:p,updateProject:update,setActiveBoardId:open,uploadMedia,legacy,onOpenCharacter}:Props&{board:Board;legacy:()=>void}){
 const undo=useRef<Board[]>([]),redo=useRef<Board[]>([]);
 const [timeline,T]=useState(b.type==="timeline");
 const [sel,S]=useState<string[]>([]),[edge,E]=useState(""),[panel,P]=useState(true);
 const [tool,A]=useState("Main"),[grid,G]=useState(true),[snap,M]=useState(false);
 const [view,V]=useState<{x:number;y:number;z:number}>(()=>{try{return JSON.parse(sessionStorage.getItem("view:"+b.id)??"null")??{x:70,y:60,z:1}}catch{return {x:70,y:60,z:1}}});
 const svg=useRef<SVGSVGElement>(null);
 const [preview,D]=useState<Node[]|null>(null),[box,B]=useState<number[]|null>(null);
 const drag=useRef<((x:number,y:number,end:boolean)=>void)|null>(null);
 const pointers=useRef(new Map<number,number[]>());
 const clip=useRef<{nodes:Node[];edges:Edge[]}>({nodes:[],edges:[]});
 const nodes=(preview??b.nodes).filter(n=>!b.hidden?.includes(n.layer||"Base"));
 const map=new Map(nodes.map(n=>[n.id,n])),rect=bounds(nodes);
 const active=nodes.filter(n=>sel.includes(n.id)),n=active[0],e=b.edges.find(v=>v.id===edge);
 const chars=new Map(p.characters.map(c=>[c.id,c]));
 const layers=Array.from(new Set(["Base",...b.nodes.map(n=>n.layer||"Base")]));
 function write(next:Board){update(d=>{const i=d.boards.findIndex(x=>x.id===b.id);if(i>=0)d.boards[i]=next})}
 function commit(fn:(d:Board)=>void){
  const next={...b,nodes:b.nodes.map(x=>({...x})),edges:b.edges.map(x=>({...x}))};
  fn(next);undo.current=[...undo.current.slice(-38),b];redo.current=[];write(next)
 }
 function back(reverse=false){
  const from=reverse?redo:undo,to=reverse?undo:redo,t=from.current.pop();
  if(t){to.current.push(b);write(t);S([]);E("")}
 }
 function change(a:Partial<Node>){commit(d=>d.nodes.forEach(v=>{if(sel.includes(v.id)&&(!v.locked||"locked" in a))Object.assign(v,a)}))}
 function route(a:Partial<Edge>){commit(d=>Object.assign(d.edges.find(x=>x.id===edge)!,a))}
 function fit(){
  const s=svg.current;if(!s)return;
  const z=Math.min(s.clientWidth/rect.w,s.clientHeight/rect.h,2);
  V({z,x:(s.clientWidth-rect.w*z)/2-rect.x*z,y:(s.clientHeight-rect.h*z)/2-rect.y*z});
 }
 useEffect(()=>{try{sessionStorage.setItem("view:"+b.id,JSON.stringify(view))}catch{}},[b.id,view]);
 function remove(){
  const ids=new Set(active.filter(v=>!v.locked).map(v=>v.id));
  commit(d=>{d.nodes=d.nodes.filter(v=>!ids.has(v.id));d.edges=d.edges.filter(v=>v.id!==edge&&!ids.has(v.sourceId)&&!ids.has(v.targetId))});S([]);E("")
 }
 function copy(){clip.current={nodes:active,edges:b.edges.filter(e=>sel.includes(e.sourceId)&&sel.includes(e.targetId))}}
 function paste(){
  const group=id(),ids=new Map(clip.current.nodes.map(v=>[v.id,id()]));
  commit(d=>{d.nodes.push(...clip.current.nodes.map(v=>({...v,id:ids.get(v.id)!,group:v.group?group:undefined,x:v.x+32,y:v.y+32})));
   d.edges.push(...clip.current.edges.map(v=>({...v,id:id(),sourceId:ids.get(v.sourceId)!,targetId:ids.get(v.targetId)!})))});
  S([...ids.values()]);E("")
 }
 function make(a:Partial<Node>={}):Node{
  return {id:id(),kind:"text",x:((svg.current?.clientWidth??800)/2-view.x)/view.z-100+12*(b.nodes.length%8),y:((svg.current?.clientHeight??500)/2-view.y)/view.z-50+12*(b.nodes.length%8),width:210,height:115,title:"Nouvelle idée",text:"",color:"#413344",imageId:null,characterId:null,characterIds:[],...a};
 }
 function link(a:string,c:string):Edge{return {id:id(),sourceId:a,targetId:c,sourceAnchor:"right",targetAnchor:"left",label:"",color:"#ef6977"}}
 function add(a:Partial<Node>={},child=false){
  const v=make(a);
  commit(d=>{if(child&&n){v.x=n.x+n.width+60;v.y=n.y;d.edges.push(link(n.id,v.id))}d.nodes.push(v)});S([v.id]);E("");P(true);A("Main")
 }
 function organize(axis:"x"|"y",spread=false){
  if(!n)return;
  const list=active.slice().sort((a,b)=>a[axis]-b[axis]);
  commit(d=>{for(const v of d.nodes){const i=list.findIndex(k=>k.id===v.id);if(i>=0&&!v.locked)v[axis]=spread?list[0][axis]+(list.at(-1)![axis]-list[0][axis])*i/Math.max(1,list.length-1):n[axis]}})
 }
 const actions:Record<string,()=>void>={Annuler:()=>back(),Rétablir:()=>back(true),Copier:copy,Couper:()=>{copy();remove()},Coller:paste,Dupliquer:()=>{copy();paste()},Supprimer:remove,Grouper:()=>change({group:id()}),Dégrouper:()=>change({group:undefined}),"Aligner X":()=>organize("x"),"Aligner Y":()=>organize("y"),"Répartir X":()=>organize("x",true),"Répartir Y":()=>organize("y",true),"Premier plan":()=>commit(d=>d.nodes.sort((a,b)=>Number(sel.includes(a.id))-Number(sel.includes(b.id)))),"Arrière-plan":()=>commit(d=>d.nodes.sort((a,b)=>Number(sel.includes(b.id))-Number(sel.includes(a.id))))};
 function down(ev:PointerEvent<SVGSVGElement>){
  const el=ev.currentTarget,r=el.getBoundingClientRect(),X=ev.clientX-r.left,Y=ev.clientY-r.top;
  el.setPointerCapture(ev.pointerId);pointers.current.set(ev.pointerId,[X,Y]);
  const pts=Array.from(pointers.current.values());
  if(pts.length>1){
   D(null);B(null);
   const distance=(a:number[],b:number[])=>Math.hypot(a[0]-b[0],a[1]-b[1]);
   drag.current=()=>{const t=Array.from(pointers.current.values());if(t.length===2)V(zoomAt(view.x,view.y,view.z,(X+pts[0][0])/2,(Y+pts[0][1])/2,distance(t[0],t[1])/Math.max(1,distance(pts[0],pts[1]))))};return
  }
  const target=ev.target as Element,k=target.closest("[data-node]")?.getAttribute("data-node"),l=target.closest("[data-edge]")?.getAttribute("data-edge");
  const x=(X-view.x)/view.z,y=(Y-view.y)/view.z;
  if(l){S([]);E(l);P(true);return}
  E("");
  if(k&&tool==="Relier"&&n&&k!==n.id){commit(d=>d.edges.push(link(n.id,k)));S([k]);return}
  if(tool==="Crayon"){
   const points=[[x,y]],v=make({title:"",form:"trait",color:"#ef6977"});
   drag.current=(u,w,end)=>{
    points.push([u,w]);const xs=points.map(t=>t[0]),ys=points.map(t=>t[1]);v.x=Math.min(...xs);v.y=Math.min(...ys);
    v.width=Math.max(1,Math.max(...xs)-v.x);v.height=Math.max(1,Math.max(...ys)-v.y);
    v.points=points.map(([a,c])=>[(a-v.x)/v.width,(c-v.y)/v.height]);
    if(end){commit(d=>d.nodes.push(v));S([v.id])}else D([...b.nodes,{...v}])
   };return
  }
  if(k){
   const t=map.get(k)!;
   const group=t.group?nodes.filter(v=>v.group===t.group).map(v=>v.id):[k];
   const multi=ev.shiftKey||ev.ctrlKey||tool==="Multiple";
   const selected=multi?(sel.includes(k)?sel.filter(a=>!group.includes(a)):[...new Set([...sel,...group])]):sel.includes(k)?sel:group;
   S(selected);
   if(t.locked||ev.button===2||tool==="Relier")return;
   const resize=target.hasAttribute("data-size");
   drag.current=(u,w,end)=>{
    if(Math.hypot(u-x,w-y)*view.z<3)return;
    const round=(a:number)=>snap?Math.round(a/20)*20:a;
    const next=b.nodes.map(a=>a.locked||!selected.includes(a.id)?a:resize?{...a,width:Math.max(30,round(a.width+u-x)),height:Math.max(30,round(a.height+w-y))}:{...a,x:round(a.x+u-x),y:round(a.y+w-y)});
    if(end)commit(d=>{d.nodes=next});else D(next)
   }
  }else if(tool==="Cadre"||ev.shiftKey){
   drag.current=(u,w,end)=>{
    const a=Math.min(x,u),c=Math.min(y,w),h=Math.abs(x-u),j=Math.abs(y-w);
    B([a,c,h,j]);if(end)S(nodes.filter(v=>v.x+v.width>=a&&v.x<=a+h&&v.y+v.height>=c&&v.y<=c+j).map(v=>v.id))
   }
  }else{
   S([]);drag.current=(u,w)=>V({...view,x:view.x+(u-x)*view.z,y:view.y+(w-y)*view.z})
  }
 }
 function move(ev:PointerEvent<SVGSVGElement>,end=false){
  if(!pointers.current.has(ev.pointerId))return;
  const r=ev.currentTarget.getBoundingClientRect(),x=ev.clientX-r.left,y=ev.clientY-r.top;
  pointers.current.set(ev.pointerId,[x,y]);
  if(ev.type!=="pointercancel")drag.current?.((x-view.x)/view.z,(y-view.y)/view.z,end);
  if(end){pointers.current.delete(ev.pointerId);drag.current=null;D(null);B(null)}
 }
 const [menu,U]=useState<number[]|null>(null);
 async function output(format:string){
  try{
   const root=svg.current!.cloneNode(true) as SVGSVGElement;
   root.querySelectorAll("[data-ui]").forEach(v=>v.remove());
   root.querySelector("#scene")!.removeAttribute("transform");
   root.setAttribute("viewBox",[rect.x,rect.y,rect.w,rect.h].join(" "));root.setAttribute("width",String(rect.w));root.setAttribute("height",String(rect.h));
   root.setAttribute("style","background:"+(b.theme==="light"?"#faf8fc":"#18161f"));
   await Promise.all([...root.querySelectorAll("image")].map(async el=>{
    const file=await loadMedia(el.dataset.media!);if(!file)throw Error();
    const reader=new FileReader();const result=await new Promise<string>((ok,no)=>{reader.onload=()=>ok(String(reader.result));reader.onerror=no;reader.readAsDataURL(file.blob)});el.setAttribute("href",result)
   }));
   const blob=new Blob([new XMLSerializer().serializeToString(root)],{type:"image/svg+xml"});
   if(format==="SVG")return downloadBlob(blob,b.name+".svg");
   const url=URL.createObjectURL(blob);
   try{
    const img=new Image();img.src=url;await img.decode();
    if(format==="PDF"){
     const frame=document.createElement("iframe");frame.style.position="fixed";frame.style.width="1px";frame.style.height="1px";document.body.append(frame);
     try{const copy=frame.contentDocument!.createElement("img");copy.src=url;copy.style.cssText="width:100%;height:92vh;object-fit:contain";frame.contentDocument!.body.append(copy);await copy.decode();frame.contentWindow!.print()}finally{setTimeout(()=>frame.remove(),60000)}
     return
    }
    const canvas=document.createElement("canvas"),scale=Math.min(2,6000/Math.max(rect.w,rect.h));canvas.width=Math.ceil(rect.w*scale);canvas.height=Math.ceil(rect.h*scale);
    canvas.getContext("2d")!.drawImage(img,0,0,canvas.width,canvas.height);canvas.toBlob(f=>f?downloadBlob(f,b.name+".png"):toast.error("Export impossible"))
   }finally{URL.revokeObjectURL(url)}
  }catch{toast.error("Export impossible : vérifiez les images et les dimensions.")}
 }
 const presets:Record<Kind,string[]>={tree:["Départ","Choix A","Choix B"],relationship:["Allié","Rival"],org:["Direction","Équipe A","Équipe B"],flow:["Début","Décision","Fin"],mind:["Sujet","Branche A","Branche B"],mood:["Ambiance","Couleurs","Décors"],family:["Parent A","Parent B","Enfant"],plan:["Exposition","Tension","Climax","Résolution"],free:["Idée","Annotation"],timeline:[]};
 function template(){
  const list=presets[b.type].map((title,i)=>make({title,x:i*280,y:0,form:b.type==="flow"&&i===1?"losange":"rectangle"}));
  const links=list.slice(1).map((v,i)=>b.type==="family"?link(list[i].id,list[2].id):link(list[["flow","plan"].includes(b.type)?i:0].id,v.id));
  layout(list,links,b.type);commit(d=>{d.nodes.push(...list);d.edges.push(...links)})
 }
 return <div className="cu cu-editor" tabIndex={0} onKeyDown={ev=>{
  if((ev.target as Element).closest("input,textarea,select"))return;
  const key=ev.key.toLowerCase(),action=ev.ctrlKey||ev.metaKey?({z:ev.shiftKey?"Rétablir":"Annuler",y:"Rétablir",c:"Copier",v:"Coller",d:"Dupliquer",x:"Couper"} as Record<string,string>)[key]:key==="delete"?"Supprimer":"";
  if(action){ev.preventDefault();actions[action]()}
 }} onClick={()=>U(null)}>
 <div className="cu-bar"><button onClick={()=>open(null)}>← Tableaux</button><input aria-label="Nom du tableau" value={b.name} onChange={ev=>commit(d=>{d.name=ev.target.value})}/>
 <button onClick={actions.Annuler}>Annuler</button><button onClick={actions.Rétablir}>Rétablir</button>
 {b.type==="timeline"&&<button onClick={()=>T(!timeline)}>{timeline?"Diagramme":"Temps"}</button>}
 {["tree","relationship"].includes(b.type)&&<button onClick={legacy}>Éditeur classique</button>}
 <button onClick={()=>P(!panel)}>Inspecteur</button></div>
 {timeline?<TimeView p={p} board={b.id} value={b.timeline} save={t=>commit(d=>{d.timeline=t})}/>:<>
 <div className="cu-bar">{["Main","Cadre","Multiple","Relier","Crayon"].map(a=><button key={a} aria-pressed={tool===a} onClick={()=>A(a)}>{a}</button>)}
 <button onClick={()=>add()}>+ Bloc</button><button onClick={()=>add({form:"annotation",color:"#835425",title:"Annotation"})}>+ Annotation</button>
 <button onClick={()=>add({form:"zone",kind:"group",width:450,height:260,title:"Zone"})}>+ Zone</button>
 {n&&<button onClick={()=>add({},true)}>+ Branche</button>}
 <button onClick={template}>Modèle · {kinds[b.type]}</button>
 <button onClick={()=>commit(d=>layout(d.nodes,d.edges,b.type))}>Organiser</button>
 <button onClick={fit}>Cadrer</button><button onClick={()=>V({x:60,y:60,z:1})}>{Math.round(view.z*100)} %</button>
 {["SVG","PNG","PDF"].map(f=><button key={f} onClick={()=>void output(f)}>{f}</button>)}</div>
 <div className="cu-work"><div className="cu-canvas">
 <svg ref={svg} aria-label="Surface graphique" tabIndex={0} width="100%" height="100%" style={{touchAction:"none",background:b.theme==="light"?"#faf8fc":"#18161f"}} onContextMenu={ev=>{ev.preventDefault();U([Math.min(ev.clientX,innerWidth-190),Math.min(ev.clientY,innerHeight-245)])}} onWheel={ev=>{const r=ev.currentTarget.getBoundingClientRect();V(zoomAt(view.x,view.y,view.z,ev.clientX-r.left,ev.clientY-r.top,Math.exp(-ev.deltaY*.002)))}} onPointerDown={ev=>{ev.currentTarget.focus();down(ev)}} onPointerMove={ev=>move(ev)} onPointerUp={ev=>move(ev,true)} onPointerCancel={ev=>move(ev,true)}>
 <defs><pattern id="dots" width={20*view.z} height={20*view.z} x={view.x} y={view.y} patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#91879f88"/></pattern>
 <marker id="tip" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto-start-reverse"><path d="M0 0 L6 3 L0 6Z" fill="context-stroke"/></marker></defs>
 {grid&&<rect data-ui="" width="100%" height="100%" fill="url(#dots)"/>}
 <g id="scene" transform={"translate("+view.x+" "+view.y+") scale("+view.z+")"}>
 {b.edges.map(l=>{
 const a=map.get(l.sourceId),c=map.get(l.targetId);if(!a||!c)return null;
 const {x,y,d}=path(l,a,c);
 return <g key={l.id} data-edge={l.id}><path d={d} fill="none" stroke={l.color} strokeWidth={l.weight||3} strokeDasharray={l.dashed?"9 6":undefined} markerEnd={l.direction==="aucune"?undefined:"url(#tip)"} markerStart={l.direction==="deux"?"url(#tip)":undefined}/><path data-ui="" d={d} fill="none" stroke={edge===l.id?"#ffcccc66":"transparent"} strokeWidth={16}/><text x={x} y={y-6} textAnchor="middle" fill={l.color}>{l.label}</text></g>
 })}
 {nodes.map(v=>{
 const {width:w,height:h}=v,c=chars.get(v.characterId??""),image=v.imageId||c?.thumbnailImageId||c?.imageIds[0],name=c?.name||v.title;
 const text=[v.text,...v.characterIds.map(i=>chars.get(i)?.name??"Fiche manquante")].join("\n").split("\n").flatMap(t=>t.match(new RegExp(".{1,"+Math.max(1,Math.floor(w/9))+"}","gu"))??[""]);
 return <g data-node={v.id} key={v.id} transform={"translate("+v.x+" "+v.y+") rotate("+(v.angle??0)+" "+w/2+" "+h/2+")"} style={{cursor:"move"}}>
 {v.points?<polyline fill="none" stroke={v.color} strokeWidth={4} points={v.points.map(([x,y])=>x*w+","+y*h).join(" ")}/>:<>
 {v.form==="ellipse"?<ellipse cx={w/2} cy={h/2} rx={w/2} ry={h/2} fill={v.color}/>:v.form==="losange"?<polygon points={w/2+",0 "+w+","+h/2+" "+w/2+","+h+" 0,"+h/2} fill={v.color}/>:<rect width={w} height={h} rx="10" fill={v.color} opacity={v.form==="zone"?.45:1}/>}
 {image&&<Picture media={image} w={w} h={h}/>}
 <text x={w/2} y={v.form==="losange"||v.form==="ellipse"?h/2:24} textAnchor="middle" fontSize={v.size||16} fill={v.ink||"#fff"}>{v.locked?"▣ ":""}{name}</text>
 {text.slice(0,Math.max(0,Math.floor((h-32)/17))).map((line,i)=><text key={i} x="10" y={45+i*17} fontSize={13} fill={v.ink||"#fff"}>{line}</text>)}</>}
 {sel.includes(v.id)&&<g data-ui=""><rect width={w} height={h} fill="none" stroke="#ff6979" strokeWidth="3"/><rect data-size="" x={w-11} y={h-11} width="18" height="18" fill="#ef4f5f" style={{cursor:"nwse-resize"}}/></g>}
 </g>})}
 {box&&<rect x={box[0]} y={box[1]} width={box[2]} height={box[3]} fill="#ef4f5f22" stroke="#ef4f5f"/>}
 </g></svg>
 <svg className="cu-map" viewBox={[rect.x,rect.y,rect.w,rect.h].join(" ")} onClick={fit}>{nodes.map(v=><rect key={v.id} x={v.x} y={v.y} width={v.width} height={v.height} fill={v.color} stroke="#bbb"/>)}</svg>
 </div>
 {panel&&<aside className="cu-side">
 <Links id={b.id}/><h2>{sel.length?sel.length+" sélectionné(s)":e?"Connexion":"Atelier"}</h2>
 {n&&<>
 {n.characterId?<button onClick={()=>onOpenCharacter(n.characterId!)}>{chars.get(n.characterId)?.name||"Fiche manquante"} ↗</button>:<input aria-label="Titre du bloc" value={n.title} onChange={ev=>change({title:ev.target.value})}/>}
 <textarea placeholder="Texte" value={n.text} onChange={ev=>change({text:ev.target.value})}/>
 <select value={n.form||"rectangle"} onChange={ev=>change({form:ev.target.value as Node["form"]})}>{opt(["rectangle","ellipse","losange","annotation","zone","trait"])}</select>
 <label>Fond <input type="color" value={n.color} onChange={ev=>change({color:ev.target.value})}/></label>
 <label>Texte <input type="color" value={n.ink||"#ffffff"} onChange={ev=>change({ink:ev.target.value})}/></label>
 {(["angle","size","width","height"] as const).map((a,i)=><label key={a}>{["Rotation","Titre","Largeur","Hauteur"][i]} <input type="number" value={n[a]??(i?16:0)} onChange={ev=>change({[a]:Math.max(i?1:-360,Number(ev.target.value))})}/></label>)}
 <button onClick={()=>change({locked:!n.locked})}>{n.locked?"Déverrouiller":"Verrouiller"}</button>
 <label>Calque <input value={n.layer??"Base"} onChange={ev=>change({layer:ev.target.value})}/></label>
 </>}
 {e&&<>
 <input placeholder="Étiquette" value={e.label} onChange={ev=>route({label:ev.target.value})}/>
 <select value={e.line??"courbe"} onChange={ev=>route({line:ev.target.value as Edge["line"]})}>{opt(["courbe","droite","angle"])}</select>
 <select value={e.direction??"aller"} onChange={ev=>route({direction:ev.target.value as Edge["direction"]})}>{opt(["aller","deux","aucune"])}</select>
 {(["sourceAnchor","targetAnchor"] as const).map(k=><select key={k} value={e[k]} onChange={ev=>route({[k]:ev.target.value})}>{opt(anchors)}</select>)}
 <input type="color" value={e.color} onChange={ev=>route({color:ev.target.value})}/>
 <input type="range" min="1" max="14" value={e.weight||3} onChange={ev=>route({weight:+ev.target.value})}/>
 <button aria-pressed={e.dashed??false} onClick={()=>route({dashed:!e.dashed})}>Pointillés</button></>}
 <div className="cu-actions">{["Copier","Couper","Coller","Dupliquer","Supprimer","Grouper","Dégrouper","Aligner X","Aligner Y","Répartir X","Répartir Y","Premier plan","Arrière-plan"].map(a=><button key={a} onClick={actions[a]}>{a}</button>)}</div>
 <h2>Insérer</h2>
 <select value="" onChange={ev=>add({kind:"character",characterId:ev.target.value,title:"Personnage"})}><option value="" disabled>Personnage…</option>{p.characters.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
 <select value="" onChange={ev=>add({kind:"image",imageId:ev.target.value,title:""})}><option value="" disabled>Image existante…</option>{assets(p).map(v=><option key={v} value={v}>{p.universe?.cards[v]?.aliases||v}</option>)}</select>
 <input type="file" accept="image/*" onChange={async ev=>{const f=ev.target.files?.[0];if(f){const [imageId]=await uploadMedia([f],"board-image");if(imageId){const v=make({imageId,kind:"image",title:"",height:200});update(d=>d.boards.find(a=>a.id===b.id)?.nodes.push(v));S([v.id]);undo.current=[];redo.current=[]}}}}/>
 <button aria-pressed={grid} onClick={()=>G(!grid)}>Grille</button><button aria-pressed={snap} onClick={()=>M(!snap)}>Magnétisme</button>
 <button onClick={()=>commit(d=>{d.theme=b.theme==="dark"?"light":"dark"})}>Fond clair / sombre</button>
 {layers.map(a=><button key={a} onClick={()=>commit(d=>{d.hidden=d.hidden?.includes(a)?d.hidden.filter(l=>l!==a):[...d.hidden??[],a]})}>{b.hidden?.includes(a)?"Afficher":"Masquer"} · {a}</button>)}
 </aside>}</div>
 {menu&&<div className="cu-context" style={{left:menu[0],top:menu[1]}}>{["Copier","Couper","Coller","Dupliquer","Supprimer","Grouper","Dégrouper"].map(k=><button key={k} onClick={actions[k]}>{k}</button>)}</div>}</>}
 </div>
}
function Picture({media,w,h}:{media:string;w:number;h:number}){
 const [url,set]=useState("");
 useEffect(()=>{let src="",live=true;void loadMedia(media).then(m=>{if(live&&m){src=URL.createObjectURL(m.blob);set(src)}});return()=>{live=false;if(src)URL.revokeObjectURL(src)}},[media]);
 return <image data-media={media} href={url||undefined} y={28} width={w} height={Math.max(1,h-32)}/>
}
