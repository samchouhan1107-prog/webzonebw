const fs=require('fs'),p=require('path');
const root=process.cwd();
const files=[];
(function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){
  if(['node_modules','.git'].includes(e.name))continue;
  const f=p.join(d,e.name);
  if(e.isDirectory())walk(f);else if(e.name.endsWith('.html'))files.push(f);
}})(root);
const missing=new Set();
for(const f of files){
  const src=fs.readFileSync(f,'utf8');
  const dir=p.dirname(f);
  const re=/(?:href|src|content)\s*=\s*["']([^"'#?]+)["']/g;
  let m;
  while((m=re.exec(src))){
    let u=m[1];
    if(/^(https?:|mailto:|data:|tel:|\/\/)/.test(u))continue;
    const res=p.resolve(dir,u);
    if(!fs.existsSync(res))missing.add(res+'   <= '+f);
  }
}
console.log(files.length+' html files scanned');
console.log(missing.size?[...missing].sort().join('\n'):'ALL LOCAL LINK/ASSET REFERENCES RESOLVE');
