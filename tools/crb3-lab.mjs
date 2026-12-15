// Developer-only. Use in a disposable world prepared with p6e-lab.mjs.
const scope="pf1-reborn";
function lab() {
  if(!game.user.isGM || game.world.id!=="reborn-lab" || !/^0\.(19|20)\.\d+$/.test(game.system.version) ||
    game.combat?.turns[0]?.actor.name!=="P6E · 星图 20") throw Error("Expected isolated CRB-3 scene");
  return game.combat.turns[0].actor;
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(fn) {
  for(let n=0;n<1000;n++) {
    const value=fn();
    if (value) return value;
    await wait(5);
  }
  throw Error("Foundry UI timeout");
}
const field=name=>[...document.querySelectorAll(`dialog[open] [name="${name}"]`)].at(-1);
const stats=values=>{
  const sorted=values.slice().sort((a,b)=>a-b);
  return {n:sorted.length,first:values[0],median:sorted[Math.ceil(sorted.length/2)-1],p95:sorted[Math.ceil(sorted.length*.95)-1]};
};
export async function run(n=30) {
  lab();
  const api=game.system.api.v1;
  const samples={},counts={};
  const queries=[["zh","闪电束"],["en","Lightning Bolt"],["book","",{book:"wizard",level:9}]];
  for(const [key,q,filters] of queries) {
    const times=samples[`api-${key}`]=[];
    for(let i=0;i<n;i++) {
      const start=performance.now();
      const rows=await api.searchCatalog(q,{source:"pack",limit:1000,...filters});
      times.push(performance.now()-start);
      if(!rows.length || (q && !rows.some(r=>r.contentId==="lightning-bolt")) ||
          (filters && rows.some(r=>!r.bindings.some(b=>b.book==="wizard" && b.level===9)))) throw Error(key);
      counts[key]=rows.length;
    }
  }
  for(const [key,q,filters] of queries) {
    const times=samples[`ui-${key}`]=[];
    for(let i=0;i<n;i++) {
      const button=await until(()=>document.querySelector('[data-reborn="search"]:not(:disabled)'));
      button.click();
      const input=await until(()=>field("q"));
      input.value=q;
      if(filters){field("book").value=filters.book;field("level").value=String(filters.level);}
      const ok=input.closest("dialog").querySelector('[data-action="ok"]');
      const start=performance.now();
      ok.click();
      const result=await until(()=>field("index"));
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      times.push(performance.now()-start);
      if (!result.options.length || ![...result.options].some(o=>o.textContent.includes(q||" 9"))) throw Error(key);
      counts[`ui-${key}`]=result.options.length;
      result.closest("dialog").querySelector('[data-action="close"]').click();
      await until(()=>!field("index") && !button.disabled);
    }
  }
  return {counts,samples,stats:Object.fromEntries(Object.entries(samples).map(([k,v])=>[k,stats(v)]))};
}

export async function fill(embed=false) {
  const actor=lab(),api=game.system.api.v1;
  const spells=await api.searchCatalog("",{type:"spell",source:"pack",book:"wizard",limit:1000});
  const ids=new Set(actor.items.filter(i=>i.type==="spell").map(i=>i.system.contentId));
  if (spells.length<396 || actor.items.size!==214) throw Error("Expected unchanged reference character");
  const docs=(await Promise.all(["spells","sizes"].map(p=>game.packs.get(`${scope}.${p}`).getDocuments()))).flat();
  const extra=spells.filter(s=>!ids.has(s.contentId)).map(s=>{
    const doc=docs.find(i=>i.id===s.id);
    if (doc?.system.contentId!==s.contentId) throw Error(s.name);
    return {name:doc.name,type:"spell",system:doc.toObject().system};
  });
  if (embed) await actor.createEmbeddedDocuments("Item",extra);
  const patch={};
  for(let level=0;level<=9;level++) {
    const known=spells.filter(s=>s.level===level).map(s=>s.contentId);
    if(!known.length) throw Error(`Empty circle ${level}`);
    patch[`system.spellSlots.wizard-${level}.known`]=known;
  }
  await actor.update(patch);
  const slots=Object.values(actor.system.spellSlots);
  if(slots.some(row=>row.capacity!==row.prepared.length) ||
    slots.flatMap(row=>row.known).length!==spells.length) throw Error("Incomplete full book");
  return {items:actor.items.size,spells:spells.length,known:slots.map(s=>s.known.length),prepared:slots.map(s=>s.prepared.length)};
}
