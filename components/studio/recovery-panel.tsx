import {useEffect,useState} from "react";
import {Button} from "@/components/ui/button";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import {managePoint,recoveryStatus,restorePoint} from "@/lib/recovery";
import {readStudioBackup,type StudioBackup} from "@/lib/project-file";
import type {StudioProject} from "@/lib/studio";

const date=(value?:number)=>value?new Date(value).toLocaleString("fr-FR"):"—";
export function RecoveryPanel({prepareShare,projects,loaded,onClose,onPoint,onReplace,onExport,onLeave}:{
  prepareShare:()=>Promise<File>;projects:StudioProject[];loaded:boolean;onClose:()=>void;
  onPoint:()=>Promise<void>;onReplace:(data:StudioBackup,ids?:string[])=>Promise<void>;
  onExport:(id?:string)=>Promise<void>;onLeave:()=>Promise<void>;
}){
  const [share,setShare]=useState<File>();
  const [status,setStatus]=useState<Awaited<ReturnType<typeof recoveryStatus>>>();
  const [candidate,setCandidate]=useState<StudioBackup>();
  const [selected,setSelected]=useState<string[]>([]);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  useEffect(()=>{void recoveryStatus().then(setStatus).catch(()=>setMessage("Historique indisponible."));},[]);
  async function run(action:()=>Promise<unknown>,done=""){
    if(busy)return;
    setBusy(true);setMessage("");
    try{await action();setStatus(await recoveryStatus());setMessage(done);}
    catch(e){setMessage(e instanceof Error?e.message:"Opération impossible.");}
    finally{setBusy(false);}
  }
  return <Dialog open onOpenChange={v=>{if(!v&&!busy)onClose();}}>
    <DialogContent className="max-h-[90svh] overflow-y-auto bg-[#17151d] text-[#eeeaf2] sm:max-w-2xl">
      <DialogHeader><DialogTitle>Sauvegardes et récupération</DialogTitle>
        <DialogDescription>Sur cet appareil · dernier enregistrement : {date(status?.local)}<br/>
        Dernier téléchargement demandé : {date(status?.external)}. Vérifiez le fichier sur disque.</DialogDescription>
      </DialogHeader>
      {message&&<div role="alert" className="rounded bg-white/10 p-3">{message}</div>}
      <fieldset disabled={busy} className="grid min-w-0 gap-4 text-sm disabled:opacity-60">
        <h3 className="font-semibold">Fichier externe · .efs ou .zip</h3>
        {loaded&&typeof navigator.share==="function"&&<Button onClick={()=>void run(async()=>{
          if(share){await navigator.share({files:[share]});setShare(undefined);return;}
          const file=await prepareShare();
          if(!navigator.canShare?.({files:[file]}))throw Error("Partage EFS incompatible : téléchargez le fichier puis partagez-le depuis Fichiers.");
          setShare(file);
        })}>{share?"Partager "+share.name:"Préparer le partage EFS"}</Button>}
        <input aria-label="Examiner une sauvegarde" className="w-full cursor-pointer rounded border border-white/20 p-3" type="file" accept=".efs,.zip" onChange={e=>{
          const file=e.target.files?.[0];e.target.value="";setCandidate(undefined);setSelected([]);
          if(file)void run(async()=>setCandidate(await readStudioBackup(file)));
        }}/>
        {candidate&&<div className="grid gap-2 rounded border border-white/20 p-3">
          <p>{candidate.report?.join(" · ")}</p>
          {candidate.projects.map(p=><label key={p.id}><input type="checkbox" checked={selected.includes(p.id)} onChange={e=>setSelected(e.target.checked?[...selected,p.id]:selected.filter(id=>id!==p.id))}/> {p.name} · {p.volumes.length} volume(s)</label>)}
          <Button disabled={!selected.length||!loaded} onClick={()=>run(()=>onReplace(candidate,selected))}>Ajouter la sélection</Button>
          <Button variant="outline" onClick={()=>run(()=>onReplace(candidate))}>Remplacer tout l’espace</Button>
        </div>}
        {loaded&&<>
          <Button onClick={()=>run(()=>onExport(),"Téléchargement demandé.")}>Exporter tous les projets</Button>
          {projects.map(p=><button className="truncate text-left hover:underline" key={p.id} onClick={()=>run(()=>onExport(p.id),"Téléchargement demandé.")}>Exporter uniquement : {p.name}</button>)}
        </>}
        <h3 className="border-t border-white/15 pt-3 font-semibold">Récupération locale · {status?.points.length??0} point(s)</h3>
        <p className="text-xs text-zinc-400">10 points automatiques maximum · toutes les 30 s si modifié. Les copies et points manuels restent sur cet appareil. Effacer les données du site efface aussi cet historique.</p>
        {loaded&&<Button onClick={()=>run(onPoint,"Point de restauration créé.")}>Créer un point manuel</Button>}
        {status?.points.map(p=><div key={p.id} className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-2">
          <span className="mr-auto">{p.label} · {date(p.date)}</span>
          <Button size="sm" onClick={()=>run(async()=>onReplace(await restorePoint(p.id)))}>Restaurer</Button>
          <Button size="sm" variant="ghost" onClick={()=>run(()=>managePoint(p.id,true))}>Dupliquer</Button>
          <Button size="sm" variant="ghost" onClick={()=>{if(confirm("Supprimer définitivement ce point local ?"))void run(()=>managePoint(p.id,false));}}>Supprimer</Button>
        </div>)}
        {loaded&&<Button variant="outline" onClick={()=>run(onLeave)}>Fermer l’espace sans l’effacer</Button>}
      </fieldset>
    </DialogContent>
  </Dialog>;
}
