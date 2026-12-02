/* Schematic download for the calculators: a vanilla structure file (gzipped NBT), which Create's Schematic Table,
   Litematica and structure blocks all load.

   Page markup: a <select> for the Minecraft version and a download button.
   Usage:
     mdSchematic.versionPicker(select, "mek-tank-mc")   -> fills the select and remembers the choice in localStorage
     mdSchematic.dataVersion(select)                    -> [version, DataVersion] for the chosen version
     mdSchematic.canGzip                                -> false in browsers without CompressionStream
     await mdSchematic.download(structure, "name.nbt")  -> structure is {DataVersion, size, palette, blocks, entities};
                                                           a block may carry nbt:{id, ...} for its block entity
   Block IDs for Mekanism are the same from 10.2 (1.18.2) to 10.7 (1.21.1); only DataVersion changes.

   The same structure also exports as a Building Gadgets 2 template, the JSON its Template Manager's Paste button reads
   from the clipboard:
     mdSchematic.bgSupported(select)                    -> false for Minecraft versions Building Gadgets 2 doesn't run on
     mdSchematic.downloadBg(structure, "name")          -> saves name.json
     await mdSchematic.copyBg(structure, "name")        -> puts the same JSON on the clipboard
     mdSchematic.bgButtons({build, name, ver, ok})      -> wires #xBg, #xBgCopy and #xBgMsg; returns render() */
(function(){
"use strict";
const VERSIONS=[["1.21.1",3955],["1.20.1",3465],["1.19.2",3120],["1.18.2",2975]];
// numbers are TAG_Int, strings TAG_String, Int32Arrays TAG_Int_Array (block entity data), arrays TAG_List, objects TAG_Compound
function encodeNbt(root){
  const out=[], te=new TextEncoder(), u8=v=>out.push(v&255), i16=v=>{ u8(v>>8); u8(v); }, i32=v=>{ u8(v>>>24); u8(v>>>16); u8(v>>>8); u8(v); };
  const str=s=>{ const b=te.encode(s); i16(b.length); for(const x of b) out.push(x); };
  const type=v=>typeof v==="number"?3:typeof v==="string"?8:v instanceof Int32Array?11:Array.isArray(v)?9:10;
  const put=v=>{ const t=type(v);
    if(t===3) i32(v); else if(t===8) str(v); else if(t===11){ i32(v.length); v.forEach(i32); }
    else if(t===9){ u8(v.length?type(v[0]):0); i32(v.length); v.forEach(put); }
    else { for(const k in v){ u8(type(v[k])); str(k); put(v[k]); } u8(0); } };
  u8(10); str(""); put(root); return new Uint8Array(out);
}
function save(blob,name){
  const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=name; document.body.append(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
async function download(structure,name){
  save(await new Response(new Blob([encodeNbt(structure)]).stream().pipeThrough(new CompressionStream("gzip"))).blob(),name);
}
/* Building Gadgets 2 (1.3.9 for 1.21.1, and the 1.20.1 branch): Template(String json) keeps name and statePosArrayList,
   an SNBT string that BG2Data.statePosListFromNBTMapArray reads: startpos and endpos {X,Y,Z}, blockstatemap (block
   states written like a structure palette entry) and statelist, one blockstatemap index for every position in the box,
   in BlockPos.betweenClosed order (x fastest, then y, then z). Positions the structure leaves out are air. A template
   has no block entity data, so nbt on a block is dropped. */
const BG_VERSIONS=["1.21.1","1.20.1"];
const snbtStr=s=>'"'+String(s).replace(/\\/g,"\\\\").replace(/"/g,'\\"')+'"';
const snbtState=p=>`{Name:${snbtStr(p.Name)}${p.Properties?`,Properties:{${Object.entries(p.Properties).map(([k,v])=>`${snbtStr(k)}:${snbtStr(v)}`).join(",")}}`:""}}`;
function bgTemplate(structure,name){
  const [sx,sy,sz]=structure.size, states=[], idx={}, used=structure.palette.map(()=>-1);
  const add=p=>{ const k=snbtState(p); return idx[k]??(idx[k]=states.push(k)-1); };
  const list=new Int32Array(sx*sy*sz).fill(add({Name:"minecraft:air"}));
  for(const b of structure.blocks){ const [x,y,z]=b.pos;
    if(used[b.state]<0) used[b.state]=add(structure.palette[b.state]);
    list[x+sx*(y+sy*z)]=used[b.state]; }
  const snbt=`{blockstatemap:[${states.join(",")}],endpos:{X:${sx-1},Y:${sy-1},Z:${sz-1}},startpos:{X:0,Y:0,Z:0},statelist:[I;${list.join(",")}]}`;
  return JSON.stringify({name,statePosArrayList:snbt,requiredItems:{}},null,2);
}
function downloadBg(structure,name){ save(new Blob([bgTemplate(structure,name)],{type:"application/json"}),name+".json"); }
async function copyBg(structure,name){ await navigator.clipboard.writeText(bgTemplate(structure,name)); }
const bgSupported=select=>!select||BG_VERSIONS.includes(select.value);
/* Wires the page's #xBg (download) and #xBgCopy buttons and the #xBgMsg status line. build() -> structure,
   name() -> file name without .json, ver -> the version <select> (none: 1.21.1 only), ok() -> false when there's nothing
   to export. Returns render(), for the page's renderExport. */
function bgButtons({build,name,ver,ok=()=>true}){
  const el=id=>document.getElementById(id), dl=el("xBg"), cp=el("xBgCopy"), msg=el("xBgMsg");
  const render=()=>{ const v=bgSupported(ver); dl.disabled=cp.disabled=!v||!ok();
    msg.textContent=v?"":"Building Gadgets 2 runs on Minecraft 1.20.1 and newer, so there's no template for "+ver.value+"."; };
  const fail=t=>()=>{ msg.textContent=t; };
  dl.onclick=()=>{ try{ downloadBg(build(),name()); msg.textContent="Saved "+name()+".json. Open it, copy all of it, then click Paste in a Template Manager."; }
    catch(e){ fail("Couldn't build the template. Reload the page and try again.")(); } };
  cp.onclick=()=>{ let s; try{ s=build(); }catch(e){ return fail("Couldn't build the template. Reload the page and try again.")(); }
    copyBg(s,name()).then(()=>{ msg.textContent="Copied. Click Paste in a Template Manager."; },
      fail("This browser didn't allow copying. Download the .json instead and copy its text.")); };
  if(ver) ver.addEventListener("change",render);
  return render;
}
function versionPicker(select,key){
  for(const [v] of VERSIONS){ const o=document.createElement("option"); o.value=o.textContent=v; select.append(o); }
  try{ const v=localStorage.getItem(key); if(VERSIONS.some(m=>m[0]===v)) select.value=v; }catch(e){}
  select.addEventListener("change",()=>{ try{ localStorage.setItem(key,select.value); }catch(e){} });
}
window.mdSchematic={
  versions:VERSIONS, encodeNbt, download, versionPicker,
  dataVersion:select=>VERSIONS.find(v=>v[0]===select.value)||VERSIONS[0],
  canGzip:typeof CompressionStream==="function",
  bgTemplate, downloadBg, copyBg, bgSupported, bgButtons,
};
})();
