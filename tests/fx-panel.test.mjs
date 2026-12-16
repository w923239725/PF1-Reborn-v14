import { afterEach, expect, it, vi } from "vitest";
import { initLoadouts } from "../src/character/loadout";
import { ensureSettled } from "../src/economy/ledger";
import { defaultLoadout } from "../src/rules/loadout";
import { fxFields, initFxPanel, parseFxFields } from "../src/qol/fx-panel";

vi.mock("../src/economy/ledger",async load=>({...await load(),ensureSettled:vi.fn(async()=>{})}));

afterEach(()=>{
  vi.resetAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const preset={style:"burst",color:"azure",asset:"jb2a.fixture"};
const form={fxStyle:preset.style,fxColor:preset.color,fxAsset:preset.asset};
const empty={fxStyle:"",fxColor:"gold",fxAsset:""};
const escape=s=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");

function fixture() {
  const bindings=[], input=vi.fn();
  const settings={labGM:"gm",governance:{disabledBooks:[],disabledPacks:[],bans:[]}};
  const gm={id:"gm",isGM:true,active:true};
  const game={settings:{settings:new Map([["pf1-reborn.governance",true]]),get:(_scope,key)=>settings[key]},
    user:gm,users:new Map([[gm.id,gm]]),actors:new Map(),items:[],combats:[],socket:{connected:true},
    i18n:{lang:"en",localize:key=>key}};
  vi.stubGlobal("game",game);
  vi.stubGlobal("Hooks",{on:(hook,fn)=>bindings.push([hook,fn])});
  vi.stubGlobal("foundry",{utils:{randomID:()=>"TestAttack000001",escapeHTML:escape},applications:{api:{DialogV2:{input}}}});
  vi.stubGlobal("ui",{notifications:{error:vi.fn()}});
  vi.spyOn(console,"error").mockImplementation(()=>{});
  initFxPanel();
  function render(hook,doc) {
    const ownerDocument={createElement:()=>({
      ownerDocument,dataset:{},children:[],
      append(el){this.children.push(el);},
      get lastElementChild(){return this.children.at(-1);},
      addEventListener(_type,listener){this.click=listener;},
      querySelector(selector){
        const key=/^\[data-reborn=(.+)\]$/.exec(selector)?.[1];
        return key && this.children.find(node=>node.dataset.reborn===key);
      }
    })};
    const card=ownerDocument.createElement("section");
    const html={ownerDocument,querySelector:selector=>selector===".reborn-card"?card:undefined};
    for (const [name,fn] of bindings) if (name===hook) fn({item:doc,actor:doc},html);
    return card.children;
  }
  function actor(slots={}) {
    const items=new Map();
    items[Symbol.iterator]=items.values;
    const a={id:"actor",uuid:"Actor.actor",name:"Rin",items,isOwner:true,visible:true,isToken:false,
      system:{spellSlots:slots,spellFx:{},loadout:structuredClone(defaultLoadout)},toObject:()=>({system:a.system}),
      update:vi.fn(async patch=>{
        for (const [path,value] of Object.entries(patch)) {
          if (path==="system.loadout") a.system.loadout=structuredClone(value);
          else if (path.startsWith("system.spellFx.==")) a.system.spellFx[path.split("==")[1]]=structuredClone(value);
          else if (path.startsWith("system.spellFx.-=")) delete a.system.spellFx[path.split("-=")[1]];
        }
        return a;
      })};
    game.actors.set(a.id,a);
    return a;
  }
  function item(type,system={},parent=null,id="item") {
    const i={id,name:"Spell <img>",type,parent,isOwner:true,visible:true,testUserPermission:()=>true,
      system,_stats:{modifiedTime:1},toObject:()=>({system:i.system}),
      update:vi.fn(async patch=>{
        const value=patch["system.fxPreset"];
        i.system.fxPreset=value && {...i.system.fxPreset,...value};
        if (value && Object.hasOwn(value,"-=asset")) {
          delete i.system.fxPreset.asset;
          delete i.system.fxPreset["-=asset"];
        }
        i._stats.modifiedTime++;
        return i;
      })};
    if (parent) parent.items.set(i.id,i);
    else game.items.push(i);
    return i;
  }
  return {game,settings,input,render,actor,item};
}

it("offers bilingual controls and accepts only strict data presets",()=>{
  const {game}=fixture();
  expect(fxFields(preset)).toContain('value="jb2a.fixture"');
  game.i18n.lang="cn";
  expect(fxFields(preset)).toContain("爆发");
  expect(fxFields({...preset,asset:'"><img src=x>'})).not.toContain("<img");
  expect(parseFxFields(form)).toEqual(preset);
  expect(parseFxFields({...form,fxStyle:"none",fxAsset:""})).toEqual({style:"none",color:"azure"});
  expect(parseFxFields(empty)).toBeUndefined();
  for (const bad of [{fxAsset:"https://bad"}, {fxAsset:"jb2a.constructor"},
    {fxStyle:"custom"}, {fxColor:"custom"}]) {
    expect(()=>parseFxFields({...form,...bad})).toThrow("Invalid");
  }
});

it("binds and clears consumable gear, replacing optional assets without bypassing inventory guards",async()=>{
  const {actor,item,input,render}=fixture();
  const i=item("gear",{identified:true,product:{recipe:{kind:"wand",spell:"magic-missile"}}},actor());
  const [edit]=render("renderGearSheet",i);
  expect(edit.dataset.reborn).toBe("fxPreset");
  input.mockResolvedValueOnce(form).mockResolvedValueOnce({...form,fxAsset:""}).mockResolvedValueOnce(empty);
  await edit.click();
  expect(i.system.fxPreset).toEqual(preset);
  expect(input.mock.calls[0][0].content).toContain("Spell &lt;img&gt;");
  await edit.click();
  expect(i.system.fxPreset).toEqual({style:"burst",color:"azure"});
  await edit.click();
  expect(i.system.fxPreset).toBeNull();
  expect(ensureSettled).toHaveBeenCalledTimes(3);
});

it("offers spell and compatible quick-technique controls only on eligible owned documents",()=>{
  const {game,settings,item,render}=fixture();
  const spell=item("spell");
  expect(render("renderSpellSheet",spell)).toHaveLength(1);
  const quick=item("feat",{technique:{template:"special",manual:"Fixture"}});
  expect(render("renderSpellSheet",quick)).toHaveLength(1);
  const hidden=item("gear",{identified:false,get technique(){throw Error("unidentified");}});
  expect(render("renderGearSheet",hidden)).toHaveLength(0);
  expect(render("renderSpellSheet",{...spell})).toHaveLength(0);
  spell.isOwner=false;
  expect(render("renderSpellSheet",spell)).toHaveLength(0);
  spell.isOwner=true;
  spell.pack="world.spells";
  expect(render("renderSpellSheet",spell)).toHaveLength(0);
  delete spell.pack;
  settings.labGM="other-gm";
  expect(game.user.isGM).toBe(true);
  expect(render("renderSpellSheet",spell)).toHaveLength(0);
});

it("rejects stale gear after settlement, including newly unidentified items",async()=>{
  const {item,input,render}=fixture();
  const i=item("gear",{identified:true,product:{recipe:{kind:"potion",spell:"cure-light-wounds"}}});
  const [edit]=render("renderGearSheet",i);
  input.mockResolvedValueOnce(form).mockResolvedValueOnce(form);
  ensureSettled.mockImplementationOnce(async()=>{i._stats.modifiedTime++;})
    .mockImplementationOnce(async()=>{i.system.identified=false;});
  await edit.click();
  await edit.click();
  expect(i.update).not.toHaveBeenCalled();
  expect(ui.notifications.error).toHaveBeenCalledTimes(2);
  expect(render("renderGearSheet",i)).toHaveLength(0);
});

it("offers only authorized known or prepared book spells without an independent item",async()=>{
  const {actor,item,settings,input,render}=fixture();
  const a=actor({"wizard-1":{known:["grease","mage-armor","magic-missile","bless"],prepared:["shield","color-spray"],
    spent:[{id:"old",spell:"burning-hands"}]}});
  item("spell",{contentId:"mage-armor"},a,"separate");
  const unreadable=item("spell",{get contentId(){throw Error("unreadable");}},a,"private");
  unreadable.visible=false;
  settings.governance.bans.push({kind:"content",id:"color-spray",reason:"Fixture ban"});
  const [edit]=render("renderCreatureSheet",a);
  expect(edit.dataset.reborn).toBe("spellFx");
  input.mockResolvedValueOnce({fxSpell:"grease"}).mockResolvedValueOnce(form);
  await edit.click();
  const content=input.mock.calls[0][0].content;
  expect(content).toContain('value="grease"');
  expect(content).toContain('value="shield"');
  expect(content).toContain('value="magic-missile"');
  for (const excluded of ["mage-armor","color-spray","bless","burning-hands"]) {
    expect(content).not.toContain(`value="${excluded}"`);
  }
  expect(a.system.spellFx).toEqual({grease:preset});
  input.mockResolvedValueOnce({fxSpell:"grease"}).mockResolvedValueOnce(empty);
  await edit.click();
  expect(a.system.spellFx).toEqual({});
});

it("rechecks spellbook policy after the FX form and before writing",async()=>{
  const {actor,settings,input,render}=fixture();
  const a=actor({"wizard-1":{known:["grease"],prepared:[]}});
  input.mockResolvedValueOnce({fxSpell:"grease"}).mockResolvedValueOnce(form);
  ensureSettled.mockImplementationOnce(async()=>{settings.governance.disabledBooks.push("crb");});
  const [edit]=render("renderCreatureSheet",a);
  await edit.click();
  expect(a.update).not.toHaveBeenCalled();
  expect(render("renderCreatureSheet",a)).toHaveLength(0);
});

it("persists a validated effect with the edited attack scheme",async()=>{
  const {actor,input,render}=fixture();
  const a=actor();
  initLoadouts();
  const [row]=render("renderCreatureSheet",a);
  const [,edit]=row.children;
  input.mockResolvedValueOnce({action:"add"}).mockResolvedValueOnce({name:"Sword",style:"main",ability:"str",
    bonus:"0",type:"slashing",enhancement:"0",count:"1",faces:"6",flat:"0",threshold:"20",multiplier:"2",
    reach:"5",minimum:"5",range:"0",partsCount:"0",...form});
  await edit.click();
  expect(input.mock.calls[1][0].content).toContain("data-fx-preset");
  expect(a.system.loadout.profiles[0].fxPreset).toEqual(preset);
  expect(ensureSettled).toHaveBeenCalledOnce();
});
