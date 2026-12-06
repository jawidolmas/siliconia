import { REF_PROGRAMS } from "../src/labs/cpu/programs";
import fs from "fs";
fs.mkdirSync("/tmp/ref",{recursive:true});
const meta:any[]=[];
for (const p of REF_PROGRAMS){ fs.writeFileSync(`/tmp/ref/${p.id}.s`, p.source+"\n"); meta.push({id:p.id,regs:p.regs,mem:p.mem??{}}); }
fs.writeFileSync("/tmp/ref/meta.json", JSON.stringify(meta));
console.log(REF_PROGRAMS.length);
