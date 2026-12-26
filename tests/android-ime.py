from playwright.sync_api import sync_playwright,expect
import os, threading, functools,http.server
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=http.server.ThreadingHTTPServer(("127.0.0.1",8127),functools.partial(Handler,directory=os.getenv("SITE","dist/client")))
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM","/usr/bin/chromium"))
    ctx=browser.new_context(user_agent="Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36",is_mobile=True,has_touch=True,viewport={"width":384,"height":832},device_scale_factor=1)
    ctx.grant_permissions(["clipboard-read","clipboard-write"])
    p=ctx.new_page()
    p.on("pageerror",lambda e: print("ERROR",e))
    p.set_default_timeout(9000)
    label=lambda s:p.get_by_label(s,exact=True)
    txt=lambda s:p.get_by_text(s,exact=True).first
    p.goto("http://127.0.0.1:8127/")
    txt("Ne charger aucune donnée").tap()
    txt("Nouveau projet").tap()
    p.locator('[role="dialog"] input').first.fill("Nuit polaire")
    txt("Créer le projet").tap()
    paper=p.locator(".superdoc-page:visible").first
    expect(paper).to_be_visible(timeout=30000)
    p.wait_for_timeout(1500)
    p.touchscreen.tap(78,133)

    cdp=ctx.new_cdp_session(p)
    def compose(word):
        for i in range(1,len(word)+1):
            cdp.send("Input.imeSetComposition",{"text":word[:i],"selectionStart":i,"selectionEnd":i})
        if word.strip():expect(p.locator(".mw-composition").first).to_have_text(word)
        cdp.send("Input.insertText",{"text":word})
        p.wait_for_timeout(180)
    expected=""
    for word in ["Bonjour"," ","été"," ","test"," ","l’avion"," ","arc-en-ciel"," ","42"," ","salut ","oui","!"]:
        compose(word)
        expected+=word
        actual=paper.inner_text().lstrip("\xa0\n")
        print(repr(expected),repr(actual))
        assert actual==expected
    cdp.send("Input.imeSetComposition",{"text":"annuler","selectionStart":7,"selectionEnd":7})
    cdp.send("Input.imeSetComposition",{"text":"","selectionStart":0,"selectionEnd":0})
    p.wait_for_timeout(250)
    assert paper.inner_text().lstrip("\xa0\n")==expected
    p.keyboard.press("Enter")
    for word in ["Un"," ","autre"," ","paragraphe"]:
        compose(word)
    expect(paper).to_contain_text("Un autre paragraphe")
    print("IME OK")
    browser.close()
