from playwright.sync_api import sync_playwright
import os,base64,pathlib
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or None)
    for count in [10,50,150,300,500]:
        page=browser.new_page()
        page.route("**/*",lambda route:route.abort())
        page.on("pageerror",lambda e:print("error",str(e)[:120]))
        page.set_content('<div id="editor"></div>')
        page.add_script_tag(path="node_modules/@hufe921/canvas-editor/dist/canvas-editor.umd.cjs")
        page.evaluate("window.canvasEditor=window['canvas-editor']")
        page.add_script_tag(path="node_modules/@hufe921/canvas-editor-plugin-docx/dist/docx.umd.cjs")
        encoded=base64.b64encode(pathlib.Path(f"{count}.docx").read_bytes()).decode()
        page.evaluate("""b=>{
          window.ed=new canvasEditor.default(document.getElementById('editor'),{main:[]})
          ed.use(docx)
          window.begin=performance.now()
          ed.command.executeImportDocx({arrayBuffer:Uint8Array.from(atob(b),c=>c.charCodeAt(0)).buffer})
        }""",encoded)
        page.wait_for_function("ed.command.getText().main.includes('ascenceur')",timeout=45000)
        print(count,page.evaluate("""()=>[document.querySelectorAll('canvas').length,ed.command.getText().main.split('ascenceur').length-1,Math.round(performance.now()-begin),ed.command.getText().header]"""))
        if count==10:
            with page.expect_download(timeout=12000) as ev:
                page.evaluate("ed.command.executeExportDocx({fileName:'roundtrip'})")
            import zipfile
            with zipfile.ZipFile(ev.value.path()) as z:
                xml=z.read("word/document.xml").decode()
                print("roundtrip",xml.count("ascenceur"),xml.count('w:type="page"'),xml.count("Heading1"),"Le passage" in str([z.read(k) for k in z.namelist() if "header" in k]))
        page.close()
    browser.close()
