import {useEffect,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {Dialog,DialogContent,DialogTitle,DialogDescription} from "@/components/ui/dialog";

type Release={version:string;name:string;published:string;changes:string[];ready:boolean;id:string};
type Install=Event&{prompt:()=>Promise<void>};
function inspect(worker:ServiceWorker,command="status"){
  return new Promise<Release>((resolve,reject)=>{
    const channel=new MessageChannel();
    const timer=setTimeout(()=>{channel.port1.close();reject(Error("Application inaccessible."));},8000);
    channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();resolve(e.data);};
    worker.postMessage(command,[channel.port2]);
  });
}
export function AppPanel({open,show,secure}:{open:boolean;show:(v:boolean)=>void;secure:()=>Promise<void>}){
  const [online,setOnline]=useState(true);
  const [active,setActive]=useState<Release>();
  const [next,setNext]=useState<Release>();
  const [install,setInstall]=useState<Install>();
  const [installed,setInstalled]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [later,setLater]=useState("");
  const reg=useRef<ServiceWorkerRegistration|null>(null);
  const activating=useRef<ServiceWorker|null>(null);
  useEffect(()=>{
    let live=true;
    function status(){setOnline(navigator.onLine);}
    function prompt(e:Event){e.preventDefault();setInstall(e as Install);}
    function done(){setInstalled(true);setInstall(undefined);}
    status();
    if(matchMedia("(display-mode: standalone)").matches)done();
    window.addEventListener("beforeinstallprompt",prompt);
    window.addEventListener("appinstalled",done);
    window.addEventListener("online",status);
    window.addEventListener("offline",status);
    function refresh(){
      if(!live)return;
      const r=reg.current;
      if(r?.active)void inspect(r.active).then(setActive).catch(()=>setActive(undefined));
      if(r?.waiting)void inspect(r.waiting).then(data=>{setNext(data);setMessage(m=>m.startsWith("Installation interrompue")?"":m);}).catch(()=>setNext(undefined));
      else setNext(undefined);
    }
    function changed(){
      if(activating.current&&navigator.serviceWorker.controller===activating.current)location.reload();
      else refresh();
    }
    function watch(){
      const worker=reg.current?.installing;
      worker?.addEventListener("statechange",()=>{
        if(worker.state==="redundant")setMessage("Installation interrompue. Vérifiez la connexion et l’espace disponible.");
        setTimeout(refresh,50);
      });
      refresh();
    }
    const sw=navigator.serviceWorker;
    sw?.addEventListener("controllerchange",changed);
    if(sw&&import.meta.env.PROD)void sw.register("./sw.js",{updateViaCache:"none"}).then(r=>{
      if(!live)return;
      reg.current=r;r.addEventListener("updatefound",watch);watch();
    }).catch(()=>setMessage("Installation hors ligne indisponible."));
    function check(){
      if(document.hidden)return;
      refresh();
      if(navigator.onLine)void reg.current?.update().catch(()=>{});
    }
    window.addEventListener("online",check);
    const timer=setInterval(check,900000);
    return ()=>{
      live=false;clearInterval(timer);
      reg.current?.removeEventListener("updatefound",watch);
      sw?.removeEventListener("controllerchange",changed);
      window.removeEventListener("online",check);
      window.removeEventListener("online",status);
      window.removeEventListener("offline",status);
      window.removeEventListener("beforeinstallprompt",prompt);
      window.removeEventListener("appinstalled",done);
    };
  },[]);
  async function apply(){
    setBusy(true);
    try{
      const worker=reg.current?.waiting;
      if(!worker||!next?.ready)throw Error("Version indisponible.");
      await secure();
      if(reg.current?.waiting!==worker)throw Error("Version modifiée, réessayez.");
      activating.current=worker;
      if(!(await inspect(worker,"activate")).ready)throw Error("Cache incomplet.");
      setTimeout(()=>{if(navigator.serviceWorker.controller===worker)location.reload();
        else {activating.current=null;setBusy(false);setMessage("Activation non confirmée.");}},5000);
    }catch(e){activating.current=null;setBusy(false);setMessage(e instanceof Error?e.message:"Mise à jour annulée.");}
  }
  const release=next||active;
  return <>
    {next?.ready&&later!==next.id&&!open&&<Button className="fixed right-4 bottom-20 z-40 shadow-xl" onClick={()=>show(true)}>Mise à jour {next.version} disponible</Button>}
    <Dialog open={open} onOpenChange={v=>{if(!busy)show(v);}}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogTitle>Mobile Experience Fix · {active?.version||"0.6.1"}</DialogTitle>
        <DialogDescription>{online?"En ligne":"Sans connexion"} · {active?.ready?"Prêt hors ligne":"Accès hors ligne non confirmé"}</DialogDescription>
        {release&&<section><b>{next?"Nouvelle version : ":""}{release.name} {release.version} · {release.published}</b>
          <ul className="list-disc pl-5 text-sm">{release.changes.map(c=><li key={c}>{c}</li>)}</ul></section>}
        {message&&<p role="status">{message}</p>}
        <fieldset disabled={busy} className="grid gap-3 text-sm">
          {next?<><Button disabled={!next.ready} onClick={apply}>{busy?"Sécurisation…":"Mettre à jour maintenant"}</Button>
            <Button variant="outline" onClick={()=>{setLater(next.id);show(false);}}>Mettre à jour plus tard</Button>
            <p>La fermeture de toutes les fenêtres peut aussi activer la nouvelle version.</p></>:
            <Button disabled={!online} onClick={()=>reg.current?reg.current.update().then(()=>setMessage("Vérification lancée.")).catch(()=>setMessage("Vérification impossible.")):setMessage("Service indisponible.")}>Vérifier les mises à jour</Button>}
          {installed?"Application installée":install?<Button onClick={()=>{void install.prompt();setInstall(undefined);}}>Installer Studio</Button>:
            "Pour installer Studio, utilisez le menu du navigateur : Installer l’application ou Ajouter à l’écran d’accueil."}
          {navigator.storage?.persist&&<Button variant="outline" onClick={()=>void navigator.storage.persist().then(ok=>setMessage(ok?"Stockage persistant accordé.":"Stockage persistant refusé.")).catch(()=>setMessage("Stockage indisponible."))}>Demander le stockage persistant</Button>}
          Le navigateur peut supprimer les données locales. Conservez une copie EFS externe.
        </fieldset>
      </DialogContent>
    </Dialog>
  </>;
}
