import { afterEach, expect, it, vi } from "vitest";
import { catalog, catalogById, packItem, validateContent, branchId } from "../src/content/catalog";
import { contentSource } from "../src/content/source";
import { classPools, derivedPools, traitRules } from "../src/content/character";
import { skillLabels } from "../src/content/view";
import { choiceList, derive, emptyBag, jobs, races } from "../src/character/rules";
import { character } from "../src/character/actor";
import { checkCore } from "../tools/validate-content.mjs";
import { initLibrary } from "../src/library";
import { wizard } from "../src/character/wizard";
import { initRules } from "../src/character/editor";

afterEach(()=>vi.unstubAllGlobals());
const item=(id,extra={})=>({...packItem(catalogById.get(id)),id,system:{contentId:id,...extra}});
const step=job=>({job,die:5,choice:"",ranks:{},feats:[],variants:[]});
const build=(job,level)=>({version:1,race:"human",flexible:"cha",
  scores:{str:10,dex:12,con:16,int:18,wis:16,cha:14},steps:Array.from({length:level},()=>step(job))});
const klass=job=>catalogById.get(`class-${job}`);

it("anchors the exact AoN feat list and rejects a substitution even at the same count",()=>{
  checkCore(catalog);
  const changed=structuredClone(catalog);
  changed.find(e=>e.type==="feat").en.name="Replacement";
  expect(()=>checkCore(changed)).toThrow("roster");
  const swapped=structuredClone(catalog);
  swapped.find(e=>e.key==="powerAttack").key="deadlyAim";
  expect(()=>checkCore(swapped)).toThrow("automation");
  const missing=structuredClone(contentSource);
  missing.entries.find(e=>e.key==="wizard").features.splice(5,1);
  expect(()=>validateContent(missing)).toThrow("progression");
  for (const job of jobs) expect(klass(job).features.map(f=>f.level)).toEqual(Array.from({length:20},(_,i)=>i+1));
});
it.each([
  ["a manual feat promoted to GM-only",rows=>rows.find(r=>r.key==="acrobatic").tier="L4"],
  ["a GM-only feat demoted to a record",rows=>rows.find(r=>r.key==="leadership").tier="L3"],
  ["an eleventh basic trait",rows=>rows.push({...rows.find(r=>r.category==="combat" && r.type==="trait")})],
  ["a ranger missing medium armor",rows=>rows.find(r=>r.key==="ranger").features[8].cn="轻甲或无甲"],
  ["an altered cleric die count",rows=>rows.find(r=>r.key==="cleric").features[8].en="Channel Energy 4d6"]
])("blocks %s before packing",(_,change)=>{
  const rows=structuredClone(catalog);
  change(rows);
  expect(()=>checkCore(rows)).toThrow(/tier|Incomplete CRB|class feature/);
});
it.each(["feat","buff"])("renders one rules button on a %s for both v14 sheet hooks",type=>{
  const handlers=new Map(),gm={isGM:true,id:"gm"};
  vi.stubGlobal("game",{user:gm,settings:{register(){},get:()=>gm.id},i18n:{localize:key=>key}});
  vi.stubGlobal("Hooks",{on:(key,fn)=>handlers.set(key,fn)});
  initRules();
  const buttons=[];
  const root={ownerDocument:{createElement:()=>({dataset:{},addEventListener(){}})},
    get lastElementChild(){return buttons.at(-1)},append:b=>buttons.push(b),
    querySelector:s=>s==="[data-reborn=rules]"?buttons.find(b=>b.dataset.reborn==="rules"):null};
  for(const hook of ["renderSpellSheet","renderGearSheet"]) handlers.get(hook)({item:{type,isOwner:true}},{querySelector:()=>root});
  expect(buttons.map(b=>b.dataset.reborn)).toEqual(["rules"]);
});
it("renders one class table when v14 invokes both the parent and concrete sheet hooks",()=>{
  const handlers=new Map();
  vi.stubGlobal("game",{settings:{register(){},get(){}},i18n:{lang:"en"},user:{}});
  vi.stubGlobal("Hooks",{on:(name,fn)=>handlers.set(name,fn)});
  initLibrary();
  const rendered=[];
  const node=()=>({dataset:{},children:[],append(child){this.children.push(child)}});
  const html={ownerDocument:{createElement:node},querySelector:key=>key==="[data-translated]"?
    rendered[0]:{prepend:el=>rendered.push(el)}};
  const doc={...item("class-wizard"),visible:true,testUserPermission:()=>true};
  for(const event of ["renderGearSheet","renderSpellSheet"]) handlers.get(event)({item:doc},html);
  expect(rendered).toHaveLength(1);
  expect(rendered[0].children[0].children).toHaveLength(21);
});
it("uses the content language in the wizard and escapes the translated label",async()=>{
  const gm={id:"gm",isGM:true,active:true};
  const values={labGM:"gm",contentLanguage:"ja",locales:{ja:{"skill-perception":{displayName:"知覚・試験"}}}};
  vi.stubGlobal("game",{user:gm,socket:{connected:true},users:new Map([[gm.id,gm]]),i18n:{lang:"cn",localize:k=>k},
    settings:{get:(_,k)=>values[k]}});
  const input=vi.fn().mockResolvedValueOnce({name:"PC",race:"human",flexible:"int",job:"fighter",
    str:10,dex:10,con:10,int:10,wis:10,cha:10}).mockResolvedValueOnce(null);
  const escapeHTML=vi.fn(s=>s);
  vi.stubGlobal("foundry",{utils:{escapeHTML},applications:{api:{DialogV2:{input}}}});
  await wizard();
  expect(input.mock.calls[1][0].content).toContain("知覚・試験");
  expect(escapeHTML).toHaveBeenCalledWith("知覚・試験");
});
it("maps all standard English and Chinese specialties to one roll key each",()=>{
  expect(branchId("craft","手艺（制陶）")).toBe(branchId("craft","工艺（烧制陶器）"));
  expect(branchId("perform","歌唱")).toBe(branchId("perform","演唱"));
  for(const [group,n] of [["perform",9],["craft",21],["profession",30]]) {
    const rows=catalog.filter(r=>r.type==="skill" && r.key===group);
    const ids=new Set(rows.map(r=>branchId(group,r.en.name)));
    expect(ids.size).toBe(n);
    for (const r of rows) expect(branchId(group,r.cn.name)).toBe(branchId(group,r.en.name));
  }
});
it("does not use an unreadable item name or a custom hidden branch as a skill fallback",()=>{
  vi.stubGlobal("game",{i18n:{lang:"en"},user:{},settings:{get:()=>undefined}});
  const skill={...item("skill-perform-dance",{branch:"Secret"}),name:"Hidden name",
    visible:true,testUserPermission:()=>false};
  const label=skillLabels({items:[skill]});
  expect(label({id:"perform:secret",en:"Perform (Secret)"})).toBe("Private specialty");
});
it.each(races)("keeps the %s template and build in sync without granting the race twice",race=>{
  vi.stubGlobal("game",{settings:{get:()=>({entries:[]})}});
  const row=catalog.find(r=>r.type==="race" && r.key===race);
  const b={...build("fighter",1),race};
  const a={items:[item(row.contentId)],system:{build:b,magic:{},wallet:emptyBag().wallet,house:{entries:[]}}};
  const d=character(a);
  const expected={...b.scores};
  for(const [k,v] of Object.entries(row.modifiers)) expected[k]+=v;
  if(row.flexible) expected.cha+=2;
  expect(d.score).toEqual(expected);
  expect(d.values.speed).toBe(row.speed);
  expect(d.values.ac).toBe(10+d.mods.dex+Number(row.size==="small"));
  expect(d.values).toEqual(derive(b).values);
});
it("suppresses same-category traits and takes the largest trait bonus across categories",()=>{
  const a={items:[item("trait-omen"),item("trait-bully"),{...item("trait-fast-talker"),sort:20}]};
  const baseline=build("fighter",1);
  const bonus=id=>derive(baseline,{...emptyBag(),rules:traitRules(a)}).ranks.find(s=>s.id===id).total;
  expect(bonus("intimidate")).toBe(4);
  expect(bonus("bluff")).toBe(3);
  a.items[1].system.enabled=false;
  expect(bonus("bluff")).toBe(4);
  expect(bonus("intimidate")).toBe(4);
});
function pool(job,rank,options={},modify=()=>{}) {
  const b=build(job,rank);
  modify(b);
  const a={items:[item(`class-${job}`,options)]};
  const d=derive(b);
  return Object.fromEntries(classPools(a,d).filter(r=>r.available).map(r=>[r.key.slice(4),r.atWill?"∞":r.max]));
}
it("tracks wild shape through its 18th-level cap, at-will transition and replacement",()=>{
  expect(pool("druid",3)).toEqual({});
  expect(pool("druid",4)).toEqual({"wild-shape":1});
  expect(pool("druid",19)).toEqual({"wild-shape":8});
  expect(pool("druid",20)).toEqual({"wild-shape":"∞"});
  expect(pool("druid",10,{},b=>b.steps[0].variants=["natureFang"])).toEqual({});
});
it("scales fixed, half-level, multiclass and periodic powers independently",()=>{
  expect(pool("paladin",19)).toEqual({"lay-on-hands":12,smite:7,"divine-bond":4});
  expect(pool("bard",17)).toEqual({performance:39,"lore-master":3});
  expect(pool("monk",5,{},b=>b.steps.push(...Array.from({length:8},()=>step("fighter"))))).toEqual({ki:5,"stunning-fist":7});
  expect(pool("rogue",4,{},b=>{b.steps[1].choice="minorMagic";b.steps[3].choice="majorMagic"}))
    .toEqual({"minor-magic":3,"major-magic":2});
  expect(pool("fighter",20)).toEqual({});
  expect(Object.values(pool("ranger",20))).toEqual([1,1,1,1,1]);
});
it("selects only granted powers and never stacks repeated paths",()=>{
  expect(pool("wizard",10,{path:"necromancy"})).toEqual({"school-universalist":7,mastery:2});
  expect(pool("wizard",10,{path:"necromancy"},b=>Object.assign(b.steps[0],{choice:"object",specialist:true})))
    .toEqual({"bonded-object":1,"school-necromancy":7,undead:7,"life-sight":10});
  expect(pool("cleric",12,{path:"luck",secondPath:"travel"}))
    .toEqual({channel:6,"domain-luck":6,fortune:2,"domain-travel":6,hop:120});
  expect(pool("cleric",8,{path:"animal",secondPath:"animal"})).toEqual({channel:6,"domain-animal":11});
  expect(pool("druid",8,{path:"plant"},b=>b.steps[0].choice="domain"))
    .toEqual({"wild-shape":3,"nature-domain-plant":6,"nature-bramble":8});
  expect(pool("druid",8,{path:"plant"},b=>b.steps[0].choice="animal")).toEqual({"wild-shape":3});
  expect(pool("sorcerer",20,{path:"draconic"})).toEqual({"blood-draconic":6,breath:3});
  expect(pool("sorcerer",20,{path:"arcane",secondPath:"object"})).toEqual({"bonded-object":1});
  expect(pool("sorcerer",20,{path:"celestial"})).toEqual({"blood-celestial":6,wings:"∞",conviction:1});
});
it("does not invent gated powers for an unbuilt NPC or a rogue who never took the advanced talent",()=>{
  expect(classPools({items:[item("class-rogue",{rank:10}),item("class-wizard",{rank:10})]})).toEqual([]);
  expect(choiceList("rogue",8)).not.toContain("defensiveRoll");
  expect(choiceList("rogue",10)).toContain("defensiveRoll");
  expect(pool("rogue",10,{path:"defensive-roll"})).toEqual({});
  expect(pool("rogue",10,{},b=>b.steps[9].choice="defensiveRoll")).toEqual({"defensive-roll":1});
});
it("does not grant two arcane bonds or an object alongside a familiar",()=>{
  const b=build("wizard",1);
  b.steps.push(step("sorcerer"));
  const a={items:[item("class-wizard"),item("class-sorcerer",{path:"arcane",secondPath:"object"})]};
  const bonds=()=>classPools(a,derive(b)).filter(p=>p.key.includes("object"));
  b.steps[0].choice="familiar";
  expect(bonds()).toEqual([]);
  b.steps[0].choice="object";
  expect(bonds().map(p=>p.max)).toEqual([1]);
});
it("does not silently charge or stack overlapping cleric and druid domains",()=>{
  const b=build("druid",5);
  b.steps[0].choice="domain";
  b.steps.push(step("cleric"),step("cleric"),step("cleric"));
  const a={items:[item("class-druid",{path:"animal"}),item("class-cleric",{path:"animal",secondPath:"fire"})]};
  const pools=classPools(a,derive(b));
  expect(pools.some(p=>p.key.includes("animal"))).toBe(false);
  expect(pools.find(p=>p.key==="crb-domain-fire").max).toBe(6);
});
it("keeps an inactive school debit dormant, without a house rule reviving it",()=>{
  const a={items:[item("class-wizard",{path:"abjuration"})]};
  const b=build("wizard",8);
  b.steps[0].specialist=true;
  const d=derive(b,{...emptyBag(),rules:[{kind:"adjust",type:"untyped",when:"always",target:"pool:crb-absorb",amount:1}]});
  const raw={"crb-absorb":{max:0,spent:10,refresh:"rest"}};
  expect(derivedPools(a,raw,d)["crb-absorb"]).toMatchObject({max:25,spent:10});
  a.items[0].system.path="divination";
  expect(derivedPools(a,raw,d)["crb-absorb"]).toBeUndefined();
  a.items[0].system.path="abjuration";
  expect(derivedPools(a,raw,d)["crb-absorb"].spent).toBe(10);
});
