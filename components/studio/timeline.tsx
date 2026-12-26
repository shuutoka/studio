import {Links} from "./universe";
import {useState,useRef,useEffect,type PointerEvent} from "react";
import {toast} from "sonner";
import {createId,type StudioProject} from "@/lib/studio";
import {relations,type Timeline,type Moment,type Calendar} from "@/lib/universe";
import {newTimeline,display,parseDate,rows,months,diagnostics} from "@/lib/time";
export function TimeView({value:t=newTimeline(),save,p,board}:{value?:Timeline;save:(t:Timeline)=>void;p:StudioProject;board:string}){
 const c=t.calendar;
 const [key,K]=useState(""),[mode,M]=useState("Frise"),[q,Q]=useState(""),[cat,C]=useState(""),[scale,Z]=useState(180),[origin,O]=useState(c.origin);
 const event=t.events.find(e=>e.id===key);
 const drag=useRef<((x:number,end:boolean)=>void)|null>(null);
 const [shift,H]=useState(0);
 function edit(fn:(draft:Timeline)=>void){const d=structuredClone(t);fn(d);save(d)}
 function jump(s:string){try{O(parseDate(s,c)??c.origin)}catch(e){toast.error(String(e))}}
 function patch(a:Partial<Moment>){edit(d=>Object.assign(d.events.find(v=>v.id===key)!,a))}
 function zoom(factor:number,x=0){const k=Math.max(.005,Math.min(1e8,scale*factor));O(origin+x/scale-x/k);Z(k)}
 useEffect(()=>{
  function focus(ev:Event){const target=(ev as CustomEvent).detail;if(target.board===board){K(target.id);O(target.date??0)}}
  window.addEventListener("cu-event",focus);
  return ()=>window.removeEventListener("cu-event",focus)
 },[board]);
 const visible=t.events.filter(e=>(!cat||e.category===cat)&&(e.title+" "+e.detail).toLowerCase().includes(q.toLowerCase())&&!t.tracks.find(v=>v.id===e.track)?.hidden).sort((a,b)=>mode==="Récit"?a.order-b.order:(a.start??Infinity)-(b.start??Infinity));
 const pts=useRef(new Map<number,number>()),pinch=useRef(0);
 function start(ev:PointerEvent<HTMLDivElement>){
  const el=ev.target as HTMLElement,entry=el.closest<HTMLElement>("[data-moment]"),v=t.events.find(e=>e.id===entry?.dataset.moment),resize=el.hasAttribute("data-end"),x=ev.clientX;
  ev.currentTarget.setPointerCapture(ev.pointerId);pts.current.set(ev.pointerId,x);
  if(pts.current.size===2){const [a,b]=[...pts.current.values()];pinch.current=Math.abs(a-b);drag.current=null;H(0);return}
  if(v)K(v.id);
  drag.current=(u,end)=>{
   if(!v){O(origin-(u-x)/scale);return}
   if(end&&Math.abs(u-x)>4&&v.start!==null){
    const delta=(u-x)/scale;
    edit(d=>{const a=d.events.find(z=>z.id===v.id)!;if(resize)a.end=Math.max(v.start!, (v.end??v.start!)+delta);
     else{a.start=v.start!+delta;if(a.end!==null)a.end+=delta}})
   }else H(u-x)
  }
 }
 function title(a:number|null){
  if(a===null)return "Sans date";
  const era=c.eras.split(",").map(v=>v.split(":")).filter(([y,label])=>label&&Number(y)<=a).sort((a,b)=>+b[0]-+a[0])[0];
  return display(a,c)+(era?" · "+era[1]:"")
 }
 const step=Math.pow(10,Math.ceil(Math.log10(135/scale)));
 const linked=event?relations(p,event.id):[];
 return <div className="cu-time">
 <div className="cu-bar">
 {["Frise","Liste","Récit"].map(a=><button key={a} aria-pressed={a===mode} onClick={()=>M(a)}>{a}</button>)}
 <button onClick={()=>{const id=createId("event");edit(d=>d.events.push({id,title:"Événement",start:origin,end:null,track:t.tracks.find(v=>!v.hidden)?.id??t.tracks[0].id,category:"",color:"#854152",approx:false,order:t.events.length+1,detail:""}));K(id)}}>+ Événement</button>
 <button onClick={()=>zoom(.5)}>−</button><button onClick={()=>zoom(2)}>+</button>
 <button onClick={()=>jump(prompt("Aller à la date",display(origin,c))??display(origin,c))}>Aller à…</button>
 <input placeholder="Rechercher un événement" value={q} onChange={ev=>Q(ev.target.value)}/>
 <select value={cat} onChange={ev=>C(ev.target.value)}><option value="">Catégories</option>{[...new Set(t.events.map(e=>e.category).filter(Boolean))].map(v=><option key={v}>{v}</option>)}</select>
 </div>
 <details><summary>Calendrier · {c.mode} · {c.unit} / Pistes</summary>
 <CalendarForm c={c} save={calendar=>{edit(d=>{d.calendar=calendar});O(calendar.origin)}}/>
 <button onClick={()=>edit(d=>d.tracks.push({id:createId("track"),title:"Nouvelle piste",color:"#977bba",hidden:false}))}>+ Piste</button>
 {t.tracks.map((v,i)=><div className="cu-bar" key={v.id}><input value={v.title} onChange={ev=>edit(d=>{d.tracks[i].title=ev.target.value})}/><input type="color" value={v.color} onChange={ev=>edit(d=>{d.tracks[i].color=ev.target.value})}/><button onClick={()=>edit(d=>{d.tracks[i].hidden=!v.hidden})}>{v.hidden?"Afficher":"Masquer"}</button><button disabled={!i} onClick={()=>edit(d=>{d.tracks.splice(i-1,0,...d.tracks.splice(i,1))})}>Monter</button></div>)}
 </details>
 {mode==="Frise"?<div className="cu-axis" onPointerDown={start} onPointerMove={ev=>{
  if(!pts.current.has(ev.pointerId))return;pts.current.set(ev.pointerId,ev.clientX);
  if(pts.current.size===2){const [a,b]=[...pts.current.values()],l=Math.abs(a-b);if(pinch.current&&l)zoom(l/pinch.current,(a+b)/2-ev.currentTarget.getBoundingClientRect().left);pinch.current=l}
  else drag.current?.(ev.clientX,false)
 }} onPointerUp={ev=>{drag.current?.(ev.clientX,true);drag.current=null;pts.current.delete(ev.pointerId);H(0)}} onPointerCancel={()=>{pts.current.clear();drag.current=null;H(0)}} onWheel={ev=>zoom(Math.exp(-ev.deltaY*.002),ev.clientX-ev.currentTarget.getBoundingClientRect().left)}>
 <div style={{height:32,position:"relative"}}>{Array.from({length:18},(_,i)=>{const a=(Math.floor(origin/step)+i)*step;return <small key={i} style={{position:"absolute",left:80+(a-origin)*scale}}>│ {title(a)}</small>})}</div>
 {t.tracks.filter(v=>!v.hidden).map(v=>{
 const list=rows(visible.filter(e=>e.track===v.id&&e.start!==null),scale);
 return <section key={v.id} style={{position:"relative",height:75+40*Math.max(0,...list.map(a=>a.row)),borderTop:"2px solid "+v.color}}><strong>{v.title}</strong>
 {list.map(({e,x,w,row})=>{
 const left=80+x-origin*scale+(key===e.id?shift:0);
 if(left+w<0||left>4000)return null;
 return <button key={e.id} data-moment={e.id} aria-pressed={key===e.id} style={{position:"absolute",top:27+row*40,left:Math.max(-10,left),width:Math.min(4500,w+Math.min(0,left+10)),background:e.color,color:"white",overflow:"hidden",textAlign:"left"}} title={title(e.start)}>{e.approx?"≈ ":""}{e.title}<span data-end="" style={{position:"absolute",right:0,paddingInline:6,cursor:"ew-resize",background:"#0006"}}>↔</span></button>
 })}</section>})}</div>:null}
 <div className="cu-actions">{visible.filter(e=>mode!=="Frise"||e.start===null).map(e=><button key={e.id} onClick={()=>{K(e.id);O(e.start??origin)}}>{mode==="Récit"?"#"+e.order+" · ":""}{e.title} · {title(e.start)} {e.end!==null?"→ "+title(e.end):""}</button>)}</div>
 <Links id={board}/>{event&&<section className="cu-box"><Links id={event.id}/><div className="cu-actions">
 <input aria-label="Titre de l’événement" value={event.title} onChange={ev=>patch({title:ev.target.value})}/>
 <select value={event.track} onChange={ev=>patch({track:ev.target.value})}>{t.tracks.map(v=><option key={v.id} value={v.id}>{v.title}</option>)}</select>
 {(["start","end"] as const).map(k=><label key={k}>{k==="start"?"Début":"Fin"}<input key={event.id+k+display(event[k],c)} placeholder={k==="start"?"Inconnue":"Instantané"} defaultValue={display(event[k],c)} onBlur={ev=>{try{patch({[k]:parseDate(ev.target.value,c)})}catch(err){toast.error(String(err));ev.target.value=display(event[k],c)}}}/></label>)}
 <label>Récit <input type="number" value={event.order} onChange={ev=>patch({order:+ev.target.value})}/></label>
 <input placeholder="Catégorie" value={event.category} onChange={ev=>patch({category:ev.target.value})}/>
 <input type="color" value={event.color} onChange={ev=>patch({color:ev.target.value})}/>
 <button aria-pressed={event.approx} onClick={()=>patch({approx:!event.approx})}>Approximatif</button>
 <button onClick={()=>{if(confirm("Supprimer cet événement ?"))edit(d=>{d.events=d.events.filter(e=>e.id!==key)})}}>Supprimer</button></div>
 <textarea placeholder="Description" value={event.detail} onChange={ev=>patch({detail:ev.target.value})}/>
 <button aria-pressed={t.check} onClick={()=>edit(d=>{d.check=!t.check})}>Vérifications</button>
 {t.check&&<p>{diagnostics(event).join(" · ")} {p.characters.filter(a=>linked.includes(a.id)).map(a=>a.name+" : "+diagnostics(event,p.universe?.cards[a.id]).join(", ")).join(" · ")}</p>}
 </section>}
 </div>
}
function CalendarForm({c,save}:{c:Calendar;save:(c:Calendar)=>void}){
 const [a,F]=useState(c);
 return <div className="cu-actions"><select value={a.mode} onChange={ev=>F({...a,mode:ev.target.value as Calendar["mode"]})}>{["Années","Grégorien","Fictif"].map(k=><option key={k}>{k}</option>)}</select>
 {(["unit","origin","eras","months","hours"] as const).map((k,i)=><label key={k}>{["Unité","Année de référence","Ères · -5:Aube,0:Empire","Mois · nom:jours","Heures par jour"][i]}<input value={a[k]} onChange={ev=>F({...a,[k]:i===1||i===4?+ev.target.value:ev.target.value})}/></label>)}
 <button onClick={()=>{try{const length=months(a,a.origin).reduce((s,v)=>s+v[1],0);if(!Number.isInteger(a.hours)||a.hours<1||a.hours>10000||!Number.isFinite(a.origin))throw Error("Vérifiez les unités");save(a);toast.info(length+" jours par cycle de référence")}catch(e){toast.error(String(e))}}}>Appliquer le calendrier</button></div>
}
