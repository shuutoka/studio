"""CHROMIUM=/tmp/chromium python -u tests/experience.py (Playwright)."""
from playwright.sync_api import sync_playwright,expect
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
import os, threading,time,json
root=Path("dist/client")
mode="original"
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kw):
        super().__init__(*args,directory=str(root),**kw)
    def log_message(self,*a): pass
    def do_GET(self):
        if mode=="fault" and self.path=="/proofing/fr.dic":
            return self.send_error(503)
        if mode!="original" and self.path=="/sw.js":
            data=(root/"sw.js").read_text().replace('"version":"0.6.1"','"version":"0.6.2"').replace('"id":"','"id":"'+mode).encode()
            self.send_response(200)
            self.send_header("Content-Type","text/javascript")
            self.end_headers()
            self.wfile.write(data)
            return
        super().do_GET()
server=ThreadingHTTPServer(("127.0.0.1",8114),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or None)
    ctx=browser.new_context(has_touch=True,viewport={"width":1450,"height":920})
    p=ctx.new_page()
    errors=[]
    p.on("pageerror",lambda e: errors.append(str(e)))
    p.set_default_timeout(12000)
    label=lambda s:p.get_by_label(s,exact=True)
    txt=lambda s:p.get_by_text(s,exact=True).first
    p.goto("http://127.0.0.1:8114/")
    txt("Ne charger aucune donnée").click()
    p.wait_for_function("!!navigator.serviceWorker.controller",timeout=45000)
    label("Application et mises à jour").click()
    expect(p.get_by_text("Prêt hors ligne",exact=False)).to_be_visible()
    print("cache",p.evaluate("async()=> (await (await caches.open((await caches.keys())[0])).keys()).length"))
    p.keyboard.press("Escape")
    dev=ctx.new_cdp_session(p)
    manifest=dev.send("Page.getAppManifest")
    assert not manifest["errors"],manifest["errors"]
    assert json.loads(manifest["data"])["display"]=="standalone"
    print("installability",dev.send("Page.getInstallabilityErrors"))
    ctx.set_offline(True)
    p.reload()
    p.wait_for_timeout(1200)
    if txt("Ne charger aucune donnée").is_visible():txt("Ne charger aucune donnée").click()
    txt("Nouveau projet").click()
    p.locator('[role="dialog"] input').first.fill("Test mobile")
    txt("Créer le projet").click()
    paper=p.locator(".superdoc-page:visible").first
    expect(paper).to_be_visible(timeout=30000)
    paper.click(position={"x":120,"y":110})
    p.keyboard.insert_text("Vallée silencieuse")
    p.wait_for_timeout(2700)
    expect(paper).to_contain_text("Vallée")
    p.once("dialog",lambda d:d.accept("Repère majeur"))
    txt("Signet").click()
    txt("Repère majeur").click()
    label("Favori").click()
    label("Ajouter un volume").click()
    expect(p.locator(".superdoc-writing-shell")).to_have_count(2)
    expect(paper).to_be_visible(timeout=30000)
    label("Comparer avec").select_option(index=1)
    expect(p.locator(".xp-reference")).to_contain_text("Vallée")
    txt("Permuter").click()
    expect(paper).to_contain_text("Vallée")
    label("Comparer avec").select_option(index=0)
    label("Activer le mode focus").click()
    label("Quitter le mode focus").click()
    p.keyboard.press("Control+k")
    label("Rechercher dans le Studio").fill("vallee")
    expect(p.locator(".xp-result").first).to_contain_text("Volume 1")
    p.keyboard.press("Escape")
    txt("Tableau de bord").click()
    p.locator(".xp-nav [aria-label=Précédent]").click()
    expect(paper).to_contain_text("Vallée")
    print("offline write, comparison, focus, history, palette OK")
    p.wait_for_timeout(1300)
    p.reload()
    expect(paper).to_contain_text("Vallée",timeout=30000)
    expect(label("Favori")).to_have_attribute("aria-pressed","true")
    for w,h in [(390,844),(844,390),(768,1024)]:
        p.set_viewport_size({"width":w,"height":h})
        p.wait_for_timeout(350)
        print(w,p.evaluate("document.documentElement.scrollWidth"))
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
        if w==390:
            txt("Chercher").tap()
            expect(label("Rechercher dans le Studio")).to_be_visible()
            p.keyboard.press("Escape")
    p.set_viewport_size({"width":1450,"height":920})
    txt("Repère majeur").click()
    txt("Paramètres").click()
    txt("Apparence et accessibilité").click()
    for title,value in [("Clair","light"),("Sombre","dark")]:
        txt(title).click()
        expect(p.locator("html")).to_have_attribute("data-studio-theme",value)
    p.locator(".xp-nav [aria-label=Précédent]").click()
    expect(paper).to_contain_text("Vallée")
    with p.expect_download() as e:txt("Sauvegarder .efs").click()
    label("Gérer les sauvegardes").click()
    label("Examiner une sauvegarde").set_input_files({"name":"offline.efs","mimeType":"application/zip","buffer":e.value.path().read_bytes()})
    expect(p.get_by_text("CRC vérifiés",exact=False)).to_be_visible()
    expect(p.locator("[role=dialog] fieldset")).to_be_enabled()
    p.keyboard.press("Escape")
    expect(p.locator("[role=dialog]")).to_have_count(0)
    print("restart, bookmarks, themes, EFS offline and touch OK")
    ctx.set_offline(False)
    def update():
        return p.evaluate("""async()=>{const r=await navigator.serviceWorker.ready;
          return new Promise((resolve,reject)=>{
            r.addEventListener('updatefound',()=>{const w=r.installing;
            w.addEventListener('statechange',()=>{if(['redundant','installed'].includes(w.state))resolve(w.state)})},{once:true});
            r.update().catch(reject);setTimeout(()=>reject('timeout'),30000)})}""")
    mode="fault"
    assert update()=="redundant"
    expect(paper).to_contain_text("Vallée")
    print("interrupted install rejected")
    mode="new"
    assert update()=="installed"
    txt("Mise à jour 0.6.2 disponible").click()
    txt("Mettre à jour plus tard").click()
    expect(paper).to_contain_text("Vallée")
    expect(p.locator("[role=dialog]")).to_have_count(0)
    label("Application et mises à jour").click()
    print(p.locator("[role=dialog]").inner_text())
    with p.expect_navigation(timeout=25000):
        txt("Mettre à jour maintenant").click()
    expect(paper).to_contain_text("Vallée",timeout=30000)
    label("Application et mises à jour").click()
    expect(txt("Mobile Experience Fix · 0.6.2")).to_be_visible()
    p.keyboard.press("Escape")
    label("Gérer les sauvegardes").click()
    expect(p.get_by_text("Avant mise à jour ·",exact=False).first).to_be_visible()
    print("defer, activate, checkpoint, restart OK",errors)
    assert not errors
    browser.close()
