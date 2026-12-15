import {readFileSync} from "node:fs";
const {packages} = JSON.parse(readFileSync(process.argv[2] || "package-lock.json","utf8"));
const direct = packages[""].dependencies;
const dev = packages[""].devDependencies;
console.log("path;version;scope;license");
for(const [path,p] of Object.entries(packages)){
  if(!path)continue;
  const name=path.slice(13);
  const scope=direct[name]?"direct":dev[name]?"dev-direct":p.dev?"dev-transitive":"transitive";
  console.log([path,p.version,scope,p.license||"UNKNOWN"].join(";"));
}
