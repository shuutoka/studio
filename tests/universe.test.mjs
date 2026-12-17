import assert from "node:assert/strict";
import test,{after} from "node:test";
import "fake-indexeddb/auto";
import {createServer} from "vite";
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,ws:false},resolve:{alias:{"@":process.cwd()}}});
after(()=>vite.close());
const load=f=>vite.ssrLoadModule("/lib/"+f+".ts");
const [studio,time,u,g,db,file,migration]=await Promise.all(["studio","time","universe","graph","studio-db","project-file","migrations/portable"].map(load));
const p=studio.createBlankProject("Monde"),settings=studio.createDefaultSettings(),line=time.newTimeline();
const b=studio.createEmptyBoard("A","tree"),person=studio.createEmptyCharacter("Lucy");
const node={id:"a",x:-312,y:12,width:95,height:60,kind:"character",color:"#aabbcc",title:"A",text:"",characterId:person.id,characterIds:[],imageId:null};
b.nodes.push(node,{...node,id:"b",x:80,characterId:null});
b.edges.push({id:"e",sourceId:"a",targetId:"b",sourceAnchor:"right",targetAnchor:"left",color:"#dd1122",label:"test"});
p.boards.push(b);p.characters.push(person);
test("v13 / EFS 14 graph preserves identifiers, negative positions and links",()=>{
 const report=[];
 const [x]=migration.migratePortable([{...p,schemaVersion:13}],14,report);
 assert.deepEqual(x.boards[0].nodes,b.nodes);
 assert.deepEqual(x.boards[0].edges,b.edges);assert.ok(report.length);
 const broken=structuredClone(x);broken.boards[0].nodes.pop();assert.throws(()=>studio.normalizeProject(broken))
});
test("local pre-migration point survives replacement",async()=>{
 const old={...p,schemaVersion:13};
 await db.replaceLocalStudio({projects:[old],media:[],settings});
 assert.equal(await db.protectCreativeMigration(),1);
 await db.replaceLocalStudio({projects:[],media:[],settings});
 await db.replaceLocalStudio(null,"before-creative");
 assert.equal((await db.loadProjects())[0].boards[0].edges[0].id,"e")
});
test("calendar dates and unknown values",()=>{
 const c={...line.calendar,mode:"Fictif",hours:30,months:"Été:50,Hiver:80"};
 for(const s of ["-400-2-75 26:59","0-1-1 0:00"])assert.equal(time.display(time.parseDate(s,c),c),s);
 assert.equal(time.parseDate("",c),null);assert.throws(()=>time.parseDate("1-1-51",c));
 c.mode="Grégorien";c.hours=24;
 assert.throws(()=>time.parseDate("1900-2-29",c));assert.equal(time.display(time.parseDate("2000-2-29",c),c),"2000-2-29 0:00")
});
test("simultaneous events, duration, ages and exceptions",()=>{
 const e={start:19,end:29};
 assert.deepEqual(time.diagnostics(e,{birth:2,death:24}),["Âge : 17","Après le décès"]);
 assert.deepEqual(time.diagnostics(e,{birth:30,exception:true}),[]);
 assert.equal(time.rows([e,e],50)[1].row,1);
 assert.equal(time.rows([e],50)[0].w,500);
 assert.ok(time.diagnostics({...e,end:3}).length);
 const events=Array.from({length:1000},(_,i)=>({...e,start:i,end:i+1}));
 const t=performance.now();for(let i=1;i<=100;i++)time.rows(events,i);
 console.log("100 x 1000 events ms",performance.now()-t);
 assert.equal(events[0].end,1)
});
test("graph layouts, zoom, reverse references and rename",()=>{
 const copy=structuredClone(b);g.layout(copy.nodes,copy.edges,"tree");assert.ok(copy.nodes[1].y>copy.nodes[0].y);
 assert.deepEqual(g.zoomAt(0,0,1,100,100,2),{x:-100,y:-100,z:2});
 assert.ok(u.relations(p,person.id).includes(b.id));
 person.name="Lune";assert.equal(u.entities(p).find(a=>a.id===person.id).name,"Lune")
});
test("EFS 15 roundtrip links, timelines, images and metadata",async()=>{
 const next=structuredClone(p);const tl=studio.createEmptyBoard("Avant","timeline");tl.timeline=line;
 line.events.push({id:"event",title:"Test",start:-500,end:0,track:"main",category:"",color:"#abc123",approx:false,order:1,detail:""});
 next.boards.push(tl);u.universe(next).links.push([person.id,"event"]);u.card(next,person.id).aliases="Lu";
 u.universe(next).assets.push("img");await db.persistMedia({id:"img",projectId:p.id,kind:"board-image",name:"img.png",mimeType:"image/png",createdAt:new Date().toISOString(),blob:new Blob(["xx"])});
 const zip=await file.createStudioBackup([next],settings);
 const result=await file.readStudioBackup(new File([zip.blob],"test.efs"));
 assert.equal(result.projects[0].boards[1].timeline.events[0].start,-500);
 assert.ok(u.relations(result.projects[0],person.id).includes("event"));
 assert.equal(result.media[0].id,"img")
})
