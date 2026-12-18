import { afterEach, expect, it, vi } from "vitest";
import { basic } from "../src/economy/pricing";
import * as exploration from "../src/ux/exploration";
import { decodeBarDrag, pinDragType } from "../src/hud/bars-state";

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

async function fixture(gm=false) {
  vi.stubGlobal("foundry",{documents:{Combat:class{}}});
  const id="Actor0123456789A",items=new Map();
  items[Symbol.iterator]=items.values;
  const actor={id,uuid:`Actor.${id}`,name:"Hero",isOwner:true,visible:true,type:"character",
    testUserPermission:()=>true,getFlag:()=>undefined,items,
    system:{hp:{value:12},magic:{},battle:{opportunities:1},manualSkills:[
      {key:"perform",id:"perform:stage",branch:"Stage",total:3,rank:1}
    ],spellSlots:{
      "cleric-1":{capacity:2,prepared:["cure-light-wounds","bless"],spent:[]},
      "cleric-0":{capacity:1,prepared:["detect-magic"],spent:[]}
    }}};
  const scene={id:"Scene0123456789A",tokens:[]};
  const token={id:"Token0123456789A",actor,actorId:id,parent:scene,actorLink:true,object:{controlled:true,isVisible:true}};
  scene.tokens.push(token);
  scene.tokens.get=id=>scene.tokens.find(t=>t.id===id);
  const user={id:gm?"gm":"pc",isGM:gm};
  vi.stubGlobal("game",{ready:true,user,scenes:Object.assign([scene],{active:scene}),actors:new Map([[id,actor]]),
    combats:[],time:{worldTime:0},i18n:{lang:"cn",localize:key=>key},settings:{get:(_,key)=>({labGM:"gm",nativeHUD:true})[key]}});
  const explore=vi.spyOn(exploration,"explore").mockResolvedValue(undefined);
  const hud=await import("../src/hud/turn");
  const actions=await import("../src/hud/actions");
  const {resolveBarReference}=await import("../src/hud/bars-actions");
  const pin=async ref=>(await resolveBarReference(ref))?.tile;
  const add=(type,id,system)=>{
    const item={type,id,uuid:`${actor.uuid}.Item.${id}`,parent:actor,name:id,documentName:"Item",
      visible:true,testUserPermission:()=>true,getFlag:()=>undefined,_stats:{modifiedTime:1},system};
    items.set(id,item);
    return item;
  };
  return {actor,token,add,explore,pin,...hud,...actions};
}

it.each([false,true])("routes selected free checks and sorted spells through exploration without a turn (GM: %s)",async gm=>{
  const f=await fixture(gm);
  const view=f.focus();
  expect(view.mode).toBe("free");
  expect(f.economy(view)).toEqual([]);
  expect(f.controls(view)).toEqual([]);
  const checks=v=>f.tiles(v,"check","");
  await f.dispatch(view,checks(view).find(t=>t.key==="check:perform:stage"),checks);
  const spells=v=>f.tiles(v,"spells","cleric-1");
  expect(spells(view).map(t=>t.key)).toEqual(["spell:cleric-1:bless:","spell:cleric-1:cure-light-wounds:"]);
  await f.dispatch(view,spells(view)[1],spells);
  const refs=f.barSpellPins(f.actor).map(r=>r.ref);
  expect(refs.map(r=>r.spell)).toEqual(["detect-magic","bless","cure-light-wounds"]);
  await (await f.pin(refs[0])).run();
  const ref=f.barCheckPins(f.actor).find(r=>r.ref.key==="initiative").ref;
  const drag=JSON.stringify({type:pinDragType,world:"world",user:game.user.id,ref});
  await (await f.pin(decodeBarDrag(drag,"world",game.user.id))).run();
  expect(f.explore.mock.calls).toEqual([
    [f.actor,{kind:"check",key:"perform:stage"}],
    [f.actor,{kind:"spell",spell:"cure-light-wounds",book:"cleric",level:1}],
    [f.actor,{kind:"spell",spell:"detect-magic",book:"cleric",level:0}],
    [f.actor,{kind:"check",key:"initiative"}]
  ]);
  expect(f.actor.system.spellSlots["cleric-1"].spent).toEqual([]);
});

it("binds consumables and limited abilities to the exact item, never concealed or empty stock",async()=>{
  const f=await fixture();
  const view=f.focus();
  const items=v=>f.tiles(v,"items","");
  for (const kind of ["potion","wand","scroll"]) {
    const item=f.add("gear",kind.padEnd(16,"0"),{identified:true,carried:true,quantity:1,
      product:{recipe:{...basic,kind,slot:"none",enhancement:0,cl:1,spell:"cure-light-wounds"},charges:1}});
    const ref={kind:"device",uuid:item.uuid};
    await (await f.pin(ref)).run();
    expect(f.explore).toHaveBeenLastCalledWith(f.actor,{kind:"device",item:item.id});
    item.system.product.charges=0;
    expect((await f.pin(ref)).run).toBeUndefined();
    item.system.identified=false;
  }
  const ability=f.add("feat","Feat0123456789AB",{technique:{template:"special",uses:1,manual:"Apply manually"}});
  expect(items(view)).toHaveLength(1);
  await f.dispatch(view,items(view)[0],items);
  expect(f.explore).toHaveBeenLastCalledWith(f.actor,{kind:"technique",item:ability.id});
  expect(f.explore).toHaveBeenCalledTimes(4);
});

it("rejects stale free clicks and bars even for a different actor's non-active combat",async()=>{
  const f=await fixture();
  const view=f.focus(),spells=v=>f.tiles(v,"spells","cleric-1");
  const tile=spells(view)[0],ref=f.barSpellPins(f.actor)[1].ref,slot=await f.pin(ref);
  game.combats.push({started:true,active:false,turns:[]});
  const waiting=f.focus();
  expect(waiting.mode).toBe("waiting");
  expect(spells(waiting)).toEqual([]);
  expect(f.reactions(waiting)).toEqual([]);
  expect((await f.pin(ref)).run).toBeUndefined();
  await expect(f.dispatch(view,tile,spells)).rejects.toThrow("StaleTurn");
  await expect(slot.run()).rejects.toThrow("StaleTurn");
  expect(f.explore).not.toHaveBeenCalled();
});

it("shows only eligible reactions while waiting, then restores the owner's action lights",async()=>{
  const f=await fixture(),scene=f.token.parent;
  f.token.disposition=1;
  const enemy={...f.actor,id:"enemy",isOwner:false};
  const token={...f.token,id:"other",actor:enemy,actorId:enemy.id,disposition:-1,object:{isVisible:true}};
  scene.tokens.push(token);
  const foe={id:"foe",actor:enemy,token},own={id:"own",actor:f.actor,token:f.token};
  const combat=game.combat={id:"battle",started:true,active:true,round:2,turn:0,combatant:foe,
    turns:[foe,own],getFlag:(_,key)=>key==="turnTracker"?"enabled":undefined};
  game.combats.push(combat);
  const waiting=f.focus();
  expect(waiting.mode).toBe("waiting");
  expect(f.tiles(waiting,"check","")).toEqual([]);
  expect(f.reactions(waiting)).toEqual(["Reborn.Battle.immediate"]);
  token.hidden=true;
  expect(f.reactions(waiting)).toEqual([]);
  combat.turn=1;
  combat.combatant=own;
  const turn=f.focus();
  expect(turn.mode).toBe("turn");
  expect(f.economy(turn).map(t=>t.key)).toEqual(["standard","move","swift","step","aoo"]);
  expect(f.reactions(turn)).toEqual([]);
});

it("offers only checks on an unlinked token and never bills its base actor",async()=>{
  const f=await fixture();
  const token=f.token;
  const actor={...f.actor,isToken:true,token,type:"npc",uuid:`Scene.${token.parent.id}.Token.${token.id}.${f.actor.uuid}`};
  Object.assign(token,{actor,actorLink:false});
  const view=f.focus();
  expect(view.actor).toBe(actor);
  expect(f.tiles(view,"spells","cleric-1")).toEqual([]);
  expect(f.tiles(view,"items","")).toEqual([]);
  expect((await f.pin(f.barSpellPins(actor)[0].ref)).run).toBeUndefined();
  const ref=f.barCheckPins(actor).find(r=>r.ref.key==="fort").ref;
  await (await f.pin(ref)).run();
  expect(f.explore).toHaveBeenCalledExactlyOnceWith(actor,{kind:"check",key:"fort"});
});
