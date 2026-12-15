"""Run against dist/client served at localhost:8112, with a disposable profile."""
from playwright.sync_api import sync_playwright, expect
import os, time, threading, functools, http.server
server = http.server.ThreadingHTTPServer(("127.0.0.1",8112),functools.partial(http.server.SimpleHTTPRequestHandler,directory="dist/client"))
threading.Thread(target=server.serve_forever,daemon=True).start()

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or None)
    page = browser.new_page(service_workers="block")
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
    page.get_by_text("Nouveau projet", exact=True).first.click()
    page.locator('[role="dialog"] input').first.fill("Test Renaissance")
    start = time.monotonic()
    page.get_by_text("Créer le projet", exact=True).click()
    paper = page.locator(".superdoc-page:visible").first
    expect(paper).to_be_visible(timeout=30000)
    print("first page seconds",round(time.monotonic()-start,2))
    paper.click(position={"x":120,"y":110})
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
    browser.close()
