import { afterEach, expect, it, vi } from "vitest";
import { workbench } from "../src/character/workbench";
import { technique } from "../src/rules/technique";

afterEach(()=>vi.unstubAllGlobals());

const bonus = (reason,overrides={}) => ({kind:"bonus",when:"always",target:"attack",amount:2,
  type:"morale",ability:"str",reason,...overrides});
const form = (overrides={}) => ({source:"",name:"Test technique",template:"weapon",action:"standard",attack:"none",
  save:"none",dc:"10",ability:"",sr:false,cl:"1",uses:"0",partsCount:"0",spell:"",manual:"Use a manual ruling.",...overrides});
const book = () => {
  const map = new Map();
  return {get:id=>map.get(id),put:doc=>map.set(doc.id,doc),delete:id=>map.delete(id),
    [Symbol.iterator]:()=>map.values()};
};

function fixture() {
  let next = 0;
  const makeActor = (id="hero") => ({
    id,uuid:`Actor.${id}`,name:"Editor <demo>",type:"character",isOwner:true,isToken:false,token:null,
    system:{house:{entries:[]}},items:book(),toObject(){return {system:structuredClone(this.system)};},
    createEmbeddedDocuments:vi.fn(async function(_type,docs){
      return docs.map(doc=>put(this,`new${++next}`,doc));
    })
  });
  const actor = makeActor();
  const gm = {id:"gm",isGM:true,active:true};
  const world = {entries:[]};
  const items = book(), actors = book(), scenes = book();
  actors.put(actor);
  const input = vi.fn();
  const game = {user:gm,users:new Map([[gm.id,gm]]),actors,items,scenes,combats:[],socket:{connected:true},
    settings:{get:(_scope,key)=>key==="labGM"?gm.id:world},i18n:{lang:"en"}};
  vi.stubGlobal("game",game);
  vi.stubGlobal("foundry",{applications:{api:{DialogV2:{input}}},utils:{escapeHTML:s=>
    s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;")}});
  function put(parent,id,{type="gear",name=id,system={}}={}) {
    const item = {id,type,name,system:structuredClone(system),parent,isOwner:true,_stats:{modifiedTime:1},
      toObject(){return {system:structuredClone(this.system)};},
      update:vi.fn(async function(patch){
        this.name = patch.name;
        if ("system.==technique" in patch) this.system.technique = structuredClone(patch["system.==technique"]);
        if ("system.defense" in patch) this.system.defense = patch["system.defense"];
        this._stats.modifiedTime++;
        return this;
      })};
    (parent?.items??items).put(item);
    return item;
  }
  function synthetic() {
    const base = makeActor("npc");
    const npc = {...makeActor("npc"),uuid:"Scene.scene.Token.token.Actor.npc",type:"npc",isToken:true};
    actors.put(base);
    const scene = {id:"scene",tokens:book()};
    const token = {id:"token",parent:scene,actor:npc,actorLink:false,baseActor:base,actorId:base.id};
    scene.tokens.put(token);
    scenes.put(scene);
    npc.token = token;
    return {npc,base,token,scene};
  }
  return {actor,input,gm,world,put,synthetic,game};
}

it("offers one bilingual dialog and writes only the applicable embedded type for each template",async()=>{
  const {actor,input,game} = fixture();
  const templates = ["weapon","wondrous","armor","sla","special","breath","gaze","buff"];
  for (const [i,template] of templates.entries()) {
    input.mockResolvedValueOnce(form({template,...(template==="armor" && {defense:"6"})}));
    if (i===1) game.i18n.lang="cn";
    await workbench(actor);
  }
  expect(input.mock.calls[0][0].window.title).toBe("Original item & ability workbench");
  expect(input.mock.calls[1][0].window.title).toBe("原创工作台");
  expect(input.mock.calls[0][0].content).toContain("data-reborn-workbench");
  expect([...actor.items].map(i=>[i.type,i.system.technique.template])).toEqual(
    templates.map((k,i)=>[i<3?"gear":i===7?"buff":"feat",k]));
  expect(actor.items.get("new3").system).toMatchObject({kind:"armor",defense:6});
});

it("stores fixed attack, multiple damage packets and independent timed branches using only eligible bonus rules",async()=>{
  const {actor,input,put,world} = fixture();
  const actorBonus = bonus("Actor bonus");
  const worldBonus = bonus("World bonus",{target:"save",type:"luck"});
  const ownedBonus = bonus("Owned bonus",{target:"ac",type:"dodge"});
  const worldItemBonus = bonus("World item bonus",{target:"damage",type:"untyped",amount:-1});
  actor.system.house.entries.push(bonus("Conditional",{when:"wounded"}),actorBonus);
  world.entries.push(worldBonus,bonus("Not a bonus",{kind:"adjust",target:"hp"}));
  put(actor,"boots",{system:{kind:"gear",house:{entries:[ownedBonus]}}});
  put(null,"charm",{system:{house:{entries:[{...worldItemBonus,script:"x"},worldItemBonus]}}});
  input.mockResolvedValue(form({template:"breath",action:"full",attack:"rangedTouch",bonus:"-4",cl:"12",sr:true,uses:"0",
    save:"ref",check:"half",dc:"16",ability:"con",partsCount:"2",manual:"",
    part0Type:"fire",part0Count:"2",part0Faces:"8",part0Flat:"-1",
    part1Type:"force",part1Count:"0",part1Faces:"6",part1Flat:"3",
    fail:true,failCondition:"prone",failRounds:"2",failRule0:true,failRule2:true,
    success:true,successCondition:"shaken",successRounds:"1",successRule1:true,successRule3:true}));
  await workbench(actor);
  const item = actor.items.get("new1");
  expect(item.system.technique).toEqual({template:"breath",action:"full",attack:"rangedTouch",bonus:-4,
    sr:true,cl:12,uses:0,save:"ref",check:"half",dc:16,ability:"con",
    parts:[{type:"fire",count:2,faces:8,flat:-1},{type:"force",count:0,faces:6,flat:3}],
    fail:{condition:"prone",rounds:2,rules:[actorBonus,ownedBonus]},
    success:{condition:"shaken",rounds:1,rules:[worldBonus,worldItemBonus]}});
  expect(item.system).not.toHaveProperty("house");
});

it("edits only original technique and defense, clears old fields, and copies a world template without economic data",async()=>{
  const {actor,input,put} = fixture();
  const economics = {kind:"shield",quantity:7,price:650,carried:true,equipped:true,weight:12,product:{charges:9}};
  const old = technique.parse({template:"armor",spell:"shield",save:"will",ability:"wis",success:{condition:"prone",rounds:1}});
  const item = put(actor,"armor1",{name:"Shield <demo>",system:{...economics,defense:4,technique:old}});
  const fromWorld = put(null,"armor2",{name:"World shield",system:{...economics,defense:4,technique:old}});
  input.mockResolvedValueOnce(form({source:"owned-armor1",mode:"edit",template:"armor",defense:"8"}))
    .mockResolvedValueOnce(form({source:"world-armor2",mode:"copy",template:"armor",defense:"5",manual:"",spell:"shield",
      dc:"15",ability:"cha"}));
  await workbench(actor,item);
  expect(input.mock.calls[0][0].content).toContain("Shield &lt;demo&gt;");
  expect(item.system).toEqual({...economics,defense:8,technique:technique.parse({template:"armor",manual:"Use a manual ruling."})});
  expect(Object.keys(item.update.mock.calls[0][0]).sort()).toEqual(["name","system.==technique","system.defense"]);
  await workbench(actor,fromWorld);
  expect(actor.items.get("new1").system).toEqual({kind:"armor",defense:5,
    technique:technique.parse({template:"armor",spell:"shield",dc:15,ability:"cha"})});
  expect(fromWorld.update).not.toHaveBeenCalled();
});

it("keeps stored bonus snapshots reusable even if the source rule no longer exists",async()=>{
  const {actor,input,put} = fixture();
  const rule = bonus("Saved bonus");
  const item = put(actor,"buff1",{type:"buff",system:{technique:technique.parse({template:"buff",fail:{rounds:1,rules:[rule]}})}});
  input.mockResolvedValueOnce(form({source:"owned-buff1",mode:"copy",template:"buff",manual:"",
    fail:true,failCondition:"",failRounds:"3",failStored0:true}));
  await workbench(actor,item);
  expect(actor.items.get("new1").system.technique.fail).toEqual({rounds:3,rules:[rule]});
  expect(item.update).not.toHaveBeenCalled();
});

it("blocks forged edits to reserved gear and rejects an item belonging to a different actor",async()=>{
  const {actor,input,put,synthetic} = fixture();
  const existing = {kind:"gear",reserved:"ledger-ref",technique:technique.parse({template:"weapon",manual:"Test"})};
  const item = put(actor,"reserved",{system:existing});
  const foreign = put(synthetic().npc,"foreign",{system:existing});
  input.mockResolvedValueOnce(form({source:"owned-reserved",mode:"edit"}));
  await expect(workbench(actor,item)).rejects.toThrow("Invalid");
  await expect(workbench(actor,foreign)).rejects.toThrow("Invalid");
  expect(item.system).toEqual(existing);
  expect(item.update).not.toHaveBeenCalled();
  expect(input).toHaveBeenCalledTimes(1);
});

it.each([
  {attack:"ranged",bonus:"5"}, {attack:"touch",bonus:"1e2"}, {save:"fort",check:"half",dc:"10",ability:"hp"},
  {sr:"on"}, {uses:"-1"}, {cl:"21"}, {partsCount:"7"}, {manual:"<script>alert(1)</script>"}, {script:"x"},
  {spell:"invalid spell"}, {spell:"shield",partsCount:"1",part0Type:"physical",part0Count:"1",part0Faces:"4",part0Flat:"0"},
  {success:true,successCondition:"stunned",successRounds:"1"}, {fail:true,failCondition:"prone",failRounds:"0"},
  {fail:true,failCondition:"",failRounds:"1"}, {fail:true,failCondition:"",failRounds:"1",failRule0:true},
  {template:"armor",defense:"100"}, {source:"owned-missing",mode:"edit"}
])("rejects malformed or forged inputs without writing: %j",async overrides=>{
  const {actor,input} = fixture();
  input.mockResolvedValue(form(overrides));
  await expect(workbench(actor)).rejects.toThrow("Invalid");
  expect(actor.createEmbeddedDocuments).not.toHaveBeenCalled();
});

it("refuses actor, item and source rule changes while the workbench is open",async()=>{
  const {actor,input,put} = fixture();
  const worldItem = put(null,"base",{type:"feat",system:{technique:technique.parse({template:"sla",spell:"shield"}),
    house:{entries:[bonus("World item rule")]}}});
  input.mockImplementationOnce(async()=>{
    actor.system.house.entries.push(bonus("Concurrent rule"));
    return form();
  }).mockImplementationOnce(async()=>{
    worldItem.system.technique.spell="bless";
    return form({source:"world-base",mode:"copy",template:"sla",spell:"shield"});
  }).mockImplementationOnce(async()=>{
    worldItem.system.house.entries[0].amount++;
    return form({template:"buff",manual:"",fail:true,failCondition:"",failRounds:"2",failRule1:true});
  });
  for (let i=0;i<3;i++) await expect(workbench(actor)).rejects.toThrow("Conflict");
  expect(actor.createEmbeddedDocuments).not.toHaveBeenCalled();
});

it("creates on a live unlinked NPC, not on its base, and rejects a replaced synthetic actor",async()=>{
  const {input,synthetic} = fixture();
  const {npc,base,token} = synthetic();
  input.mockResolvedValueOnce(form());
  await workbench(npc);
  expect(npc.items.get("new1")?.parent).toBe(npc);
  expect(base.createEmbeddedDocuments).not.toHaveBeenCalled();
  input.mockImplementationOnce(async()=>{
    token.actor = {...npc};
    return form();
  });
  await expect(workbench(npc)).rejects.toThrow("Conflict");
  expect(npc.createEmbeddedDocuments).toHaveBeenCalledTimes(1);
});

it("requires a designated owner and rejects later loss of ownership",async()=>{
  const {actor,gm,input,game} = fixture();
  const other = {id:"other",isGM:true,active:true};
  game.user=other;
  await expect(workbench(actor)).rejects.toThrow("Unavailable");
  game.user=gm;
  actor.isOwner=false;
  await expect(workbench(actor)).rejects.toThrow("Invalid");
  expect(input).not.toHaveBeenCalled();
  actor.isOwner=true;
  input.mockImplementationOnce(async()=>{actor.isOwner=false;return form();});
  await expect(workbench(actor)).rejects.toThrow("Invalid");
  expect(actor.createEmbeddedDocuments).not.toHaveBeenCalled();
});

it("cancels without writing and blocks reentry while a creation is in flight",async()=>{
  const {actor,input} = fixture();
  input.mockResolvedValueOnce(null).mockResolvedValue(form());
  await workbench(actor);
  expect(actor.createEmbeddedDocuments).not.toHaveBeenCalled();
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  const create = actor.createEmbeddedDocuments.getMockImplementation();
  actor.createEmbeddedDocuments.mockImplementationOnce(async(...args)=>{
    entered.resolve();
    await release.promise;
    return create.call(actor,...args);
  });
  const saving = workbench(actor);
  await entered.promise;
  try { await expect(workbench(actor)).rejects.toThrow("Conflict"); }
  finally { release.resolve(); await saving; }
  expect(actor.createEmbeddedDocuments).toHaveBeenCalledTimes(1);
});
