import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
const req=createRequire(process.cwd()+"/package.json");
const {openDocument}=await import(pathToFileURL(process.cwd()+"/node_modules/@casualoffice/opendoc-viewer/src/node.js"));
const mammoth=req("mammoth");
for(const n of [10,50,150,300,500]){
 const buffer=readFileSync(n+".docx");
 const start=performance.now();
 const doc=await openDocument(buffer,{fontProvider:null});
 const ms=Math.round(performance.now()-start);
 const rss=Math.round(process.memoryUsage().rss/1048576);
 const pdf=doc.toPdf();
 const result=[n,doc.pageCount,doc.outline().length,ms,rss,pdf.length];
 doc.free();
 const t=performance.now();
 const {value}=await mammoth.convertToHtml({buffer});
 console.log([...result,Math.round(performance.now()-t),value.match(/<h1>/g)?.length,value.includes("<strong>ascenceur</strong>")].join(";"));
}
