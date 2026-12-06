# Usage: npx vite-node scripts/export_ref_programs.ts ; then run this file. Needs java and RARS 1.6 at /home/claude/rars.jar (github.com/TheThirdOne/rars/releases).
# Runs each reference program in RARS (compact data at zero) and compares registers and memory.
import json,subprocess,re
meta=json.load(open('meta.json'))
allok=True
for m in meta:
    regs=[f"x{i}" for i in range(1,32)]
    cmd=["java","-jar","/home/claude/rars.jar","nc","mc","CompactDataAtZero"]+regs+["0x00000000-0x00000040",m['id']+".s"]
    out=subprocess.run(cmd,capture_output=True,text=True).stdout
    r={}
    for l in out.splitlines():
        mm=re.match(r"x(\d+)\t0x([0-9a-f]+)",l)
        if mm: r[int(mm.group(1))]=int(mm.group(2),16)
    words=[]
    for l in out.splitlines():
        if l.startswith("Mem["):
            words+= [int(x,16) for x in re.findall(r"0x([0-9a-f]{8})",l.split("\t",1)[1])]
    bad=[]
    for k,v in m['regs'].items():
        k=int(k); got=r.get(k,0)
        if got!=(v & 0xffffffff): bad.append(f"x{k}: siliconia {v & 0xffffffff:#x} rars {got:#x}")
    for k,v in m['mem'].items():
        k=int(k); got=words[k] if k<len(words) else None
        if got!=(v & 0xffffffff): bad.append(f"mem[{k}]: siliconia {v & 0xffffffff:#x} rars {got}")
    print(m['id'],"OK" if not bad else bad, "| err:" if 'rror' in out else "")
    if 'rror' in out: print(out[:300])
