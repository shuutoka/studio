import type {Node,Edge} from "./universe";
import type {BoardAnchor} from "./studio";
export const anchors:BoardAnchor[]=["top","bottom","left","right","top-left","bottom-left","top-right","bottom-right"];
export function bounds(nodes:Node[]){
 if(!nodes.length)return {x:0,y:0,w:850,h:500};
 let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
 for(const n of nodes){
 const d=n.angle?Math.hypot(n.width,n.height)/2:0;
 x=Math.min(x,n.x,n.x+n.width/2-d);y=Math.min(y,n.y,n.y+n.height/2-d);
 r=Math.max(r,n.x+n.width,n.x+n.width/2+d);b=Math.max(b,n.y+n.height,n.y+n.height/2+d);
 }
 return {x:x-50,y:y-50,w:r-x+100,h:b-y+100};
}
function anchor(n:Node,a:string){
 const x=n.width*(a.includes("left")?-.5:a.includes("right")?.5:0),y=n.height*(a.includes("top")?-.5:a.includes("bottom")?.5:0);
 const t=(n.angle||0)*Math.PI/180;
 return [n.x+n.width/2+x*Math.cos(t)-y*Math.sin(t),n.y+n.height/2+y*Math.cos(t)+x*Math.sin(t)];
}
export function path(e:Edge,a:Node,b:Node){
 const [x,y]=anchor(a,e.sourceAnchor),[u,v]=anchor(b,e.targetAnchor),m=(x+u)/2,h=(y+v)/2;
 const vertical=e.sourceAnchor.startsWith("top")||e.sourceAnchor.startsWith("bottom");
 const bend=vertical?[x,h,u,h]:[m,y,m,v];
 return {x:m,y:h,d:"M"+x+" "+y+(e.line==="angle"?" L"+bend.join(" ")+" L":e.line==="droite"?" L":" C"+bend.join(" ")+" ")+u+" "+v};
}
export function layout(nodes:Node[],edges:Edge[],mode:string){
 const depth=new Map<string,number>(),children=new Map<string,string[]>(),counts=new Map<number,number>();
 const targets=new Set(edges.map(e=>e.targetId));
 for(const e of edges){const list=children.get(e.sourceId)??[];list.push(e.targetId);children.set(e.sourceId,list)}
 const queue=nodes.filter(n=>!targets.has(n.id)).map(n=>n.id);
 for(const id of queue)depth.set(id,0);
 for(let i=0;i<queue.length;i++)for(const child of children.get(queue[i])??[])if(!depth.has(child)){queue.push(child);depth.set(child,depth.get(queue[i])!+1)}
 const w=Math.max(200,...nodes.map(n=>n.width))+65,h=Math.max(110,...nodes.map(n=>n.height))+60;
 nodes.forEach((n,i)=>{
  if(n.locked)return;
  const level=depth.get(n.id)??0,col=counts.get(level)??0;counts.set(level,col+1);
  if(mode==="mind"||mode==="flow"){n.x=level*w;n.y=col*h}
  else if(mode==="relationship"){const angle=i*2*Math.PI/nodes.length,r=Math.max(w,h)*Math.max(1,nodes.length/6);n.x=r*Math.cos(angle);n.y=r*Math.sin(angle)}
  else if(["tree","family","org"].includes(mode)){n.x=col*w;n.y=level*h}
  else {const k=mode==="plan"?4:Math.ceil(Math.sqrt(nodes.length));n.x=i%k*w;n.y=Math.floor(i/k)*h}
 });
}
export function zoomAt(x:number,y:number,z:number,X:number,Y:number,f:number){
 const k=Math.min(6,Math.max(.02,z*f));return {x:X-(X-x)*k/z,y:Y-(Y-y)*k/z,z:k};
}
