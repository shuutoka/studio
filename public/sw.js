const build=/*BUILD*/null;
if(build){
  // First generation: enfer-fatal-studio-renaissance-0.5.0
  const prefix="enfer-fatal-studio-offline:"+self.registration.scope+":";
  const name=prefix+build.id;
  const url=path=>new URL(path,self.registration.scope).href;
  const paths=Object.keys(build.files);
  async function prepare(){
    const cache=await caches.open(name);
    const queue=paths.slice();
    async function download(){
      while(queue.length){
        const path=queue.shift();
        const response=await fetch(url(path),{cache:"no-store",redirect:"error"});
        if(!response.ok)throw Error(path);
        const hash=await crypto.subtle.digest("SHA-256",await response.clone().arrayBuffer());
        const hex=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("");
        if(hex!==build.files[path])throw Error("Version incohérente : "+path);
        await cache.put(url(path),response);
      }
    }
    const jobs=await Promise.allSettled(Array.from({length:4},download));
    if(jobs.some(r=>r.status==="rejected")){
      await caches.delete(name);
      throw Error("Installation incomplète");
    }
  }
  self.addEventListener("install",event=>event.waitUntil(prepare()));
  self.addEventListener("activate",event=>event.waitUntil((async()=>{
    await self.clients.claim();
    for(const key of await caches.keys()){
      if((key.startsWith(prefix)&&key!==name)||key==="enfer-fatal-studio-renaissance-0.4.0")await caches.delete(key);
    }
  })()));
  self.addEventListener("fetch",event=>{
    const req=event.request;
    if(req.method!=="GET"||!req.url.startsWith(self.registration.scope))return;
    let path=req.url.slice(self.registration.scope.length).split("?")[0];
    if(path.endsWith("/")||!path)path+="index.html";
    if(!Object.hasOwn(build.files,path))return;
    event.respondWith(caches.open(name).then(cache=>cache.match(url(path))).then(res=>res||fetch(req)));
  });
  self.addEventListener("message",event=>event.waitUntil((async()=>{
    const entries=new Set((await (await caches.open(name)).keys()).map(r=>r.url));
    const ready=paths.every(p=>entries.has(url(p)));
    event.ports[0]?.postMessage({...build.release,id:build.id,ready});
    if(ready&&event.data==="activate")await self.skipWaiting();
  })()));
}
