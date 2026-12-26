"""Pass one or more paths to compiled static sites, oldest first."""
import sys,os,time,threading,statistics
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kw):super().__init__(*args,directory=site,**kw)
    def log_message(self,*a):pass
server=ThreadingHTTPServer(("127.0.0.1",8117),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or None)
    for site in sys.argv[1:]:
        samples=[]
        for _ in range(5):
            c=browser.new_context(service_workers="block")
            p=c.new_page()
            t=time.monotonic()
            p.goto("http://127.0.0.1:8117/")
            p.get_by_text("Ne charger aucune donnée",exact=True).wait_for()
            samples.append(round(1000*(time.monotonic()-t)))
            c.close()
        print(site,samples,statistics.median(samples))
    browser.close()
