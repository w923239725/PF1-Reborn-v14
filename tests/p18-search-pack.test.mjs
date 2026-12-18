import { basename, dirname } from "node:path";
import { expect, it, vi } from "vitest";
import { catalog, catalogByDoc } from "../src/content/catalog";
import { sizeBuffs, sizeSpells } from "../src/spells/size";

const {files,compilePack}=vi.hoisted(()=>({files:new Map(),compilePack:vi.fn()}));
vi.mock("@foundryvtt/foundryvtt-cli",()=>({compilePack}));
vi.mock("../tools/public-bundle.mjs",()=>({checkPublicBundle:vi.fn()}));
vi.mock("vite",()=>({runnerImport:async()=>({module:await import("../src/content/catalog")})}));
vi.mock("node:fs/promises",async importOriginal=>({
  ...await importOriginal(),mkdir:vi.fn(),mkdtemp:async()=>"pack-source",rm:vi.fn(),
  writeFile:async(path,text)=>{
    if (files.has(path)) throw Error(`Duplicate path: ${path}`);
    files.set(path,JSON.parse(text));
  }
}));

it("writes native Item folders and links without moving or re-keying any catalog or size document",async()=>{
  await import("../tools/pack.mjs");
  expect(compilePack.mock.calls.map(([,path])=>basename(path))).toEqual(["content","spells","sizes"]);
  const sizes=new Set([...sizeSpells.map(s=>s.docId),...sizeBuffs.map(s=>s.id)]);
  const seen=new Set();
  for (const pack of ["content","spells","sizes"]) {
    const docs=[...files].filter(([path])=>basename(dirname(path))===pack).map(([,doc])=>doc);
    const folders=new Map(docs.filter(d=>d._key===`!folders!${d._id}`).map(d=>[d._id,d]));
    const items=docs.filter(d=>!folders.has(d._id));
    for (const folder of folders.values()) {
      expect(folder.type).toBe("Item");
      expect(folder._id).toMatch(/^[A-Za-z0-9]{16}$/);
      if (folder.folder) expect(folders.get(folder.folder)?.folder).toBeNull();
      expect(docs.some(d=>d.folder===folder._id)).toBe(true);
    }
    for (const item of items) {
      const entry=catalogByDoc.get(item._id),dir=folders.get(item.folder);
      expect(item._key).toBe(`!items!${item._id}`);
      expect(item.system.contentId).toBe(entry?.contentId??"");
      expect(pack).toBe(sizes.has(item._id)?"sizes":entry.type==="spell"?"spells":"content");
      expect(dir?.sorting).toBe("m");
      expect(seen.has(item._id)).toBe(false);
      seen.add(item._id);
      if (pack==="spells") expect(dir.name).toContain(`Circle ${Math.min(...entry.bindings.map(b=>b.level))}`);
    }
    if (pack==="content") {
      const root=d=>folders.get(d.folder).folder??d.folder;
      expect(new Set(items.map(root)).size).toBe(6);
      const gear=items.filter(i=>i.type==="gear");
      expect(gear).toHaveLength(320);
      expect(new Set(gear.map(root)).size).toBe(1);
      const counts=Object.values(Object.groupBy(gear,i=>i.folder)).map(rows=>rows.length);
      expect(counts.sort((a,b)=>a-b)).toEqual([3,6,9,12,12,18,36,49,82,93]);
      expect(new Set(items.filter(i=>i.type==="feat").map(i=>i.folder)).size).toBe(4);
    }
  }
  expect(seen).toEqual(new Set([...catalog.map(e=>e.docId),...sizes]));
});
