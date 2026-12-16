"""Run against dist/client served at localhost:8112, with a disposable profile."""
from playwright.sync_api import sync_playwright, expect
import os, time, threading, functools, http.server
server = http.server.ThreadingHTTPServer(("127.0.0.1",8112),functools.partial(http.server.SimpleHTTPRequestHandler,directory="dist/client"))
threading.Thread(target=server.serve_forever,daemon=True).start()

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or None)
    context = browser.new_context(service_workers="block")
    page = context.new_page()
    page.set_default_timeout(12000)
    external, errors = [], []
    def intercept(route):
        if route.request.url.startswith("http://127.0.0.1:8112/"):
            return route.continue_()
        external.append(route.request.url.split("?")[0])
        route.abort()
    page.route("**/*", intercept)
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.goto("http://127.0.0.1:8112/")
    page.get_by_text("Ne charger aucune donnée", exact=True).click()
    for label in ["Visionneuse","Paramètres","Informations légales"]:
        expect(page.get_by_text(label,exact=True).first).to_be_visible()
    page.get_by_text("Nouveau projet", exact=True).first.click()
    page.locator('[role="dialog"] input').first.fill("Test Renaissance")
    start = time.monotonic()
    page.get_by_text("Créer le projet", exact=True).click()
    paper = page.locator(".superdoc-page:visible").first
    expect(paper).to_be_visible(timeout=30000)
    print("first page seconds",round(time.monotonic()-start,2))
    paper.click(position={"x":120,"y":110})
    if os.getenv("BOLD"):
        page.keyboard.insert_text("Après un ")
        page.wait_for_timeout(250)
        page.keyboard.press("Control+b")
        page.wait_for_timeout(250)
        page.keyboard.insert_text("ascenceur")
        page.wait_for_timeout(250)
        page.keyboard.press("Control+b")
        page.wait_for_timeout(250)
        page.keyboard.type(" émotionnel",delay=40)
    else:
        page.keyboard.insert_text("Après un ascenceur émotionnel")
    page.wait_for_timeout(3000)
    print("requests",external,"errors",errors,"page",paper.inner_text()[:100])
    expect(paper).to_contain_text("Après un ascenceur émotionnel")
    page.evaluate("window.originalPaper=document.querySelector('.superdoc-writing-shell')")
    page.get_by_label("Ajouter un volume",exact=True).click()
    expect(page.locator(".superdoc-writing-shell")).to_have_count(2)
    expect(paper).to_be_visible(timeout=25000)
    page.get_by_role("tab",name="Volume 1").click()
    expect(paper).to_contain_text("Après un ascenceur émotionnel")
    page.get_by_text("Tableau de bord",exact=True).first.click()
    target=page.locator('input[type="number"]').first
    target.fill("4")
    expect(page.get_by_text("50%",exact=True).first).to_be_visible()
    page.get_by_text("Écriture",exact=True).first.click()
    expect(paper).to_contain_text("Après un ascenceur émotionnel")
    assert page.evaluate("window.originalPaper === document.querySelector('[data-session-active=true]')")
    with page.expect_download(timeout=30000) as event:
        page.get_by_text("Sauvegarder .efs",exact=True).first.click()
    import zipfile, json
    with zipfile.ZipFile(event.value.path()) as z:
        assert z.testzip() is None
        volumes=json.loads(z.read("studio.json"))["projects"][0]["volumes"]
        assert len(volumes)==2 and "ascenceur" in volumes[0]["documentText"]
        if os.getenv("BOLD"):
            import io,xml.etree.ElementTree as ET
            def formatting(z,first):
                item=next(m for m in json.loads(z.read("manifest.json"))["media"] if m["id"]=="writing-docx-"+first["id"])
                with zipfile.ZipFile(io.BytesIO(z.read(item["path"]))) as doc:
                    root=ET.fromstring(doc.read("word/document.xml"))
                    ns="{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
                    return [("".join(t.text or "" for t in r.iter(ns+"t")),any(b.get(ns+"val") not in ("0","false") for b in r.iter(ns+"b"))) for r in root.iter(ns+"r")]
            initial=formatting(z,volumes[0])
            print("initial",initial[:10])
            assert "".join(t for t,b in initial if b)=="ascenceur"
    print("navigation, progression and EFS OK",external,errors)
    assert not external and not errors
    if os.getenv("PROOF"):
        page.wait_for_timeout(15000)
        pos=paper.evaluate("""el=>{
          const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT)
          while(walker.nextNode()){
            const n=walker.currentNode,i=n.data.indexOf("ascenceur")
            if(i<0)continue
            const r=document.createRange();r.setStart(n,i);r.setEnd(n,i+9)
            const b=r.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]
          }
        }""")
        assert pos
        page.mouse.click(*pos,button="right")
        page.get_by_text("ascenseur",exact=True).first.click(timeout=8000)
        expect(paper).to_contain_text("Après un ascenseur émotionnel")
        if os.getenv("BOLD"):
            import io,xml.etree.ElementTree as ET
            with page.expect_download(timeout=30000) as archive:
                page.get_by_text("Sauvegarder .efs",exact=True).first.click()
            with zipfile.ZipFile(archive.value.path()) as z:
                first=json.loads(z.read("studio.json"))["projects"][0]["volumes"][0]
                item=next(m for m in json.loads(z.read("manifest.json"))["media"] if m["id"]=="writing-docx-"+first["id"])
                with zipfile.ZipFile(io.BytesIO(z.read(item["path"]))) as doc:
                    root=ET.fromstring(doc.read("word/document.xml"))
                    ns="{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
                    runs=[("".join(t.text or "" for t in r.iter(ns+"t")),any(b.get(ns+"val") not in ("0","false") for b in r.iter(ns+"b"))) for r in root.iter(ns+"r")]
                    print("runs",runs[:10])
                    assert "".join(t for t,b in runs)=="Après un ascenseur émotionnel"
                    assert "".join(t for t,b in runs if b)=="ascenseur"
    if os.getenv("RECOVERY"):
        page.once("dialog",lambda d:d.accept())

        page.get_by_label("Gérer les sauvegardes").click()
        if os.getenv("AUTO"):
            page.keyboard.press("Escape")
            page.wait_for_timeout(31000)
            page.get_by_label("Gérer les sauvegardes").click()
            expect(page.get_by_text("Automatique ·",exact=False).first).to_be_visible()
            print("automatic point OK")
        page.get_by_text("Créer un point manuel",exact=True).click()
        expect(page.get_by_text("Point de restauration créé.",exact=True)).to_be_visible()
        page.get_by_text("Dupliquer",exact=True).first.click()
        expect(page.get_by_text("Copie · Manuel",exact=False)).to_be_visible()
        page.get_by_text("Restaurer",exact=True).first.click()
        expect(page.get_by_text("Test Renaissance",exact=True).first).to_be_visible()
        expect(page.get_by_text("Sauvegardes et récupération",exact=True)).not_to_be_visible()
        expect(page.locator("header").first).to_contain_text("Enregistré localement")
        page.reload()
        expect(page.get_by_text("Test Renaissance",exact=True).first).to_be_visible()
        page.get_by_text("Test Renaissance",exact=True).first.click()
        page.get_by_text("Écriture",exact=True).first.click()
        expect(paper).to_contain_text("Après un asc",timeout=30000)
        page.get_by_label("Gérer les sauvegardes").click()
        page.get_by_label("Examiner une sauvegarde").set_input_files({
          "name":"Test.efs","mimeType":"application/zip","buffer":event.value.path().read_bytes()})
        expect(page.get_by_text("CRC vérifiés",exact=False)).to_be_visible()
        page.once("dialog",lambda d:d.accept())
        page.get_by_text("Remplacer tout l’espace",exact=True).click()
        expect(page.get_by_text("Sauvegardes et récupération",exact=True)).not_to_be_visible()
        page.get_by_text("Test Renaissance",exact=True).first.click()
        page.get_by_text("Écriture",exact=True).first.click()
        expect(paper).to_contain_text("Après un ascenceur émotionnel",timeout=30000)
        print("portable EFS import OK")
        other=page.context.new_page()
        other.goto("http://127.0.0.1:8112/")
        expect(other.get_by_text("Écriture bloquée",exact=False)).to_be_visible()
        other.close()
        print("recovery, restart, exclusive tab OK",errors)
        assert not errors
    browser.close()
