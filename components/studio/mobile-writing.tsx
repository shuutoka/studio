"use client";

import {useEffect,useRef,useState} from "react";
import {Bold,Italic,Underline,Undo2,Redo2,ZoomIn,Ellipsis} from "lucide-react";

import {phoneMedia} from "@/hooks/use-mobile";
export {phoneMedia};
const items=[["undo","Annuler",Undo2],["redo","Rétablir",Redo2],["bold","Gras",Bold],
  ["italic","Italique",Italic],["underline","Souligner",Underline]] as const;

// Presentation only. Never write into the IME textarea or the painted document.
export function PhoneFormat({active,execute,copy}:{active:boolean;copy:()=>Promise<void>;execute:(id:string)=>void}){
  const bar=useRef<HTMLDivElement>(null);
  const lens=useRef<HTMLDivElement>(null);
  // docx-engine 0.22.0 handles non-Latin commits itself, but drops this
  // exact subset at compositionend. Recheck before any engine upgrade.
  useEffect(()=>{
    const shell=bar.current?.parentElement;
    if(!shell||!active)return;
    let host:HTMLTextAreaElement|null=null;
    const preview=shell.querySelector<HTMLElement>(".mw-composition");
    function clear(){
      host=null;
      if(preview)preview.textContent="";
    }
    function start(event:CompositionEvent){
      if(!(event.target instanceof HTMLTextAreaElement)||!event.target.matches("[data-v2-ime-host=true]"))return;
      if(!matchMedia(phoneMedia).matches&&!/Android/i.test(navigator.userAgent))return;
      host=event.target;
    }
    function update(event:CompositionEvent){
      if(host&&host===event.target&&preview)preview.textContent=event.data;
    }
    // Bubble after the engine has closed its IME session. Never replay a
    // partial composition, a cancelled edit or an event for another volume.
    function end(event:CompositionEvent){
      if(!host||host!==event.target)return;
      const target=host;
      clear();
      if(event.defaultPrevented||document.activeElement!==target||
         shell?.dataset.sessionActive!=="true"||shell.dataset.drawingActive==="true")return;
      if(!/^[A-Za-z]+(?:[ '’-]+[A-Za-z]+)*$/.test(event.data.trim()))return;
      target.dispatchEvent(new InputEvent("beforeinput",{
        inputType:"insertText",data:event.data,bubbles:true,cancelable:true,composed:true
      }));
    }
    shell.addEventListener("compositionstart",start,true);
    shell.addEventListener("compositionupdate",update,true);
    shell.addEventListener("compositionend",end);
    shell.addEventListener("focusout",clear,true);
    return ()=>{
      clear();
      shell.removeEventListener("compositionstart",start,true);
      shell.removeEventListener("compositionupdate",update,true);
      shell.removeEventListener("compositionend",end);
      shell.removeEventListener("focusout",clear,true);
    };
  },[active]);
  const [reading,setReading]=useState(false);
  const [more,setMore]=useState(false);
  useEffect(()=>{
    const shell=bar.current?.parentElement;
    if(!shell||!active)return;
    const mq=matchMedia(phoneMedia);
    let frame=0;
    function follow(){
      frame=0;
      if(!shell||!mq.matches)return;
      const view=shell.querySelector<HTMLElement>(".superdoc__sub-document");
      const caret=shell.querySelector(".sd-v2-local-selection-caret");
      const output=lens.current;
      if(!output||!view||!caret||!shell.contains(document.activeElement)){
        if(output)output.textContent="";
        return;
      }
      const c=caret.getBoundingClientRect(),box=view.getBoundingClientRect();
      if(!c.height||!box.height)return;
      const pad=Math.min(24,box.height*.15);
      const delta=c.bottom>box.bottom-pad?c.bottom-box.bottom+pad:c.top<box.top+pad?c.top-box.top-pad:0;
      if(Math.abs(delta)>1)view.scrollTop+=delta;
      if(reading)return;
      // Resolve just the painted line under the caret, not the whole volume.
      const rect=caret.getBoundingClientRect();
      const y=rect.top+rect.height/2;
      let line:Element|null=null;
      for(const x of [rect.left-2,rect.left+3,box.left+box.width/2]){
        line=document.elementsFromPoint(x,y).find(el=>el.matches(".superdoc-line")&&view.contains(el))??null;
        if(line)break;
      }
      if(!line){
        const page=Array.from(view.querySelectorAll(".superdoc-page")).find(el=>{
          const r=el.getBoundingClientRect();return r.top<=y&&r.bottom>=y;
        });
        line=Array.from(page?.querySelectorAll(".superdoc-line")??[]).find(el=>{
          const r=el.getBoundingClientRect();return r.top<=y&&r.bottom>=y&&rect.left>=r.left-3&&rect.left<=r.right+3;
        })??null;
      }
      const text=line?.textContent??"";
      if(output.textContent!==text)output.textContent=text;
      if(output.scrollHeight>output.clientHeight&&line){
        const r=line.getBoundingClientRect();
        output.scrollTop=(output.scrollHeight-output.clientHeight)*Math.max(0,(rect.left-r.left)/r.width);
      }
    }
    function schedule(){
      if(mq.matches&&!frame)frame=requestAnimationFrame(follow);
    }
    const observer=new MutationObserver(entries=>{
      if(entries.some(m=>m.type!=="attributes"||(m.target as Element).matches(".sd-v2-local-selection-caret")))schedule();
    });
    const stage=shell.querySelector(".v2-super-editor__stage");
    function monitor(){
      observer.disconnect();
      if(stage&&mq.matches)observer.observe(stage,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["style"]});
      schedule();
    }
    monitor();mq.addEventListener("change",monitor);
    const resize=new ResizeObserver(schedule);
    resize.observe(shell);
    const area=shell.querySelector(".superdoc__sub-document");
    if(area)resize.observe(area);
    const events=["input","keyup","pointerup","compositionend","focusin","focusout"];
    events.forEach(name=>shell.addEventListener(name,schedule,true));
    window.visualViewport?.addEventListener("resize",schedule);
    schedule();
    return ()=>{
      events.forEach(name=>shell.removeEventListener(name,schedule,true));
      window.visualViewport?.removeEventListener("resize",schedule);
      mq.removeEventListener("change",monitor);observer.disconnect();resize.disconnect();cancelAnimationFrame(frame);
    };
  },[active,reading,more]);
  return <>
    <div ref={bar} className="mw-format" data-more={more} role="group" aria-label="Mise en forme rapide" onPointerDown={e=>e.preventDefault()} onMouseDown={e=>e.preventDefault()}>
      {items.map(([id,label,Icon])=><button key={id} disabled={!active} aria-label={label} onClick={()=>execute(id)}><Icon/></button>)}
      <button aria-pressed={!reading} aria-label="Loupe de rédaction" onClick={()=>setReading(!reading)}><ZoomIn/></button>
      <button aria-expanded={more} aria-label="Mise en forme avancée" onClick={()=>setMore(!more)}><Ellipsis/></button>
    </div>
    {more&&<div className="mw-copy"><button onPointerDown={e=>e.preventDefault()} onMouseDown={e=>e.preventDefault()} onClick={()=>void copy()}>Copier le texte</button>
      <button onClick={()=>setMore(false)}>Fermer</button></div>}
    <div className="mw-composition" aria-hidden="true"/>
    <div aria-hidden="true" ref={lens} className="mw-lens" hidden={reading||!active}/>
  </>;
}
