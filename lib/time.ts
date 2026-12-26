import type {Calendar,Timeline,Moment,Card} from "./universe";
export const newTimeline=():Timeline=>({tracks:[{id:"main",title:"Histoire générale",color:"#ee6976",hidden:false}],events:[],calendar:{mode:"Années",unit:"an",origin:0,eras:"",months:"Aube:30, Soleil:30, Nuit:30",hours:24},check:true});
export function months(c:Calendar,y:number){
 if(c.mode==="Années")return [["",1] as const];
 if(c.mode==="Grégorien")return [31,y%4===0&&(y%100!==0||y%400===0)?29:28,31,30,31,30,31,31,30,31,30,31].map((n,i)=>[String(i+1),n] as const);
 const list=c.months.split(",").map(s=>s.trim().split(":"));
 if(!list.length||list.some(([m,n])=>!m||!Number.isInteger(+n)||+n<1||+n>100000))throw Error("Mois : Nom:jours, Nom:jours");
 return list.map(([m,n])=>[m,+n] as const)
}
export function parseDate(s:string,c:Calendar){
 if(!s.trim())return null;
 if(c.mode==="Années"){const t=Number(s.replace(",","."));if(Number.isFinite(t)&&Math.abs(t)<1e10)return t;throw Error("Année incorrecte")}
 const match=/^(-?\d{1,8})(?:-(\d+)-(\d+))?(?: (\d+):(\d+))?$/.exec(s.trim());
 if(!match)throw Error("Format : année-mois-jour hh:mm");
 const y=+match[1],m=+(match[2]||1),d=+(match[3]||1),h=+(match[4]||0),i=+(match[5]||0),a=months(c,y);
 if(!a[m-1]||d<1||d>a[m-1][1]||h>=c.hours||i>=60)throw Error("Date hors calendrier");
 const sum=(n:number)=>a.slice(0,n).reduce((t,v)=>t+v[1],0);
 return y+(sum(m-1)+d-1+(h+i/60)/c.hours)/sum(a.length);
}
export function display(t:number|null,c:Calendar){
 if(t===null)return "";
 if(c.mode==="Années")return String(+t.toFixed(7));
 const y=Math.floor(t),a=months(c,y),total=a.reduce((s,v)=>s+v[1],0)*c.hours*60;
 let rest=Math.min(total-1,Math.round((t-y)*total)),m=0;
 while(m<a.length-1&&rest>=a[m][1]*c.hours*60){rest-=a[m][1]*c.hours*60;m++}
 return y+"-"+(m+1)+"-"+(1+Math.floor(rest/(c.hours*60)))+" "+Math.floor(rest/60)%c.hours+":"+String(rest%60).padStart(2,"0")
}
export function diagnostics(e:Moment,c?:Card){
 const messages:string[]=[];
 if(e.start===null)messages.push("Date manquante");
 else{
 if(e.end!==null&&e.end<e.start)messages.push("Fin antérieure au début");
 if(c&&!c.exception){
 if(c.birth!==undefined)messages.push(e.start<c.birth?"Avant la naissance":"Âge : "+Math.floor(e.start-c.birth));
 if(c.death!==undefined&&(e.end??e.start)>c.death)messages.push("Après le décès");
 if(c.birth!==undefined&&c.death!==undefined&&c.death<c.birth)messages.push("Décès avant naissance")
 }}
 return messages
}
export function rows(events:Moment[],scale:number){
 const ends:number[]=[];
 return events.map(e=>{
 const x=(e.start??0)*scale,w=Math.max(138,((e.end??e.start??0)-(e.start??0))*scale);
 let row=ends.findIndex(t=>t<=x);if(row<0)row=ends.length;ends[row]=x+w+5;
 return {e,x,w,row}
 })
}
