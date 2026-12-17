import { afterEach, expect, it, vi } from "vitest";
import { chargePath, chargeStop, tacticalModifiers } from "../src/rules/encounter";
import { attackScheme, defaultLoadout } from "../src/rules/loadout";
import { energyTypes } from "../src/rules/mitigation";
import { activeTurn, turnWrite } from "../src/lab/turn";
import { runCommand } from "../src/lab/battle";
import { reverse } from "../src/lab/battle-ledger";
import { events, opportunities, statuses, tactics } from "../src/lab/battle-state";
import { initCards } from "../src/lab/cards";
import { planCharge } from "../src/lab/charge";
import { evidence, footprint, rangedAttack, threat } from "../src/lab/space";

const privateLog=new Map(),scope="pf1-reborn";
vi.mock("../src/economy/ledger",async original=>({
  ...await original(),
  ensureSettled:async()=>{},
  cardRecords:async combatId=>Object.fromEntries([...privateLog].flatMap(([key,value])=>
    key.startsWith(`card_${combatId}_`)?[[key.slice(22),value]]:[])),
  saveCardRecord:async (combatId,id,value)=>{privateLog.set(`card_${combatId}_${id}`,value);},
  combatPrivate:async (key,value)=>{
    if (key) privateLog.set(key,value);
    return Object.fromEntries(privateLog);
  }
}));
afterEach(()=>{vi.unstubAllGlobals();privateLog.clear();});

class TokenCollection extends Map {
  [Symbol.iterator]() { return this.values(); }
}

function fixture(policy="chat") {
  const scene={id:"arena",grid:{type:1,size:100,distance:5,units:"ft"},levels:{size:1},
    tokens:new TokenCollection(),walls:new Map(),regions:new Map(),
    dimensions:{sceneRect:{contains:(x,y)=>x>=0 && y>=0 && x<2000 && y<2000}}};
  const flags=new Map([["turnTracker","enabled"]]),turns=[];
  let serial=0;
  const id=()=>String(++serial).padStart(16,"0");
  function add(name,x,y,disposition,width=1,height=1) {
    const ref=id(),own=new Map();
    const system={attack:{base:7,cmb:12,morale:0,markedMorale:0},ac:15,dr:0,defenses:{maneuver:14},
      damage:{count:1,faces:6,flat:1,extraD6:0,threshold:20,multiplier:2},hp:{value:30,temp:0,max:30},
      energy:Object.fromEntries(energyTypes.map(type=>[type,{immune:false,resistance:0}])),
      battle:{threatens:true,reflexes:true,opportunities:3,reach:5,minimum:5,strikes:1},speed:30,
      loadout:structuredClone(defaultLoadout),magic:{enhancement:0,bow:false},spellSlots:{},nonlethal:0};
    const actor={id:ref,type:"npc",uuid:`Actor.${ref}`,items:[],prototypeToken:{hidden:false},system,
      getFlag:(_,key)=>own.get(key),update:vi.fn(async patch=>{
        for (const [k,v] of Object.entries(patch)) {
          if (k.startsWith("system.hp.")) system.hp[k.slice(10)]=v;
          else if (k.startsWith(`flags.${scope}.`)) own.set(k.slice(17),structuredClone(v));
        }
        return actor;
      })};
    const token={id:ref,name,x,y,width,height,disposition,actor,parent:scene,level:"floor",elevation:0,
      actorId:ref,actorLink:true,object:{isVisible:true},move:vi.fn(async p=>{
        Object.assign(token,p,{movement:{id:id(),animation:{ended:Promise.resolve()}}});
        return true;
      })};
    const p={id:ref,actor,token};
    turns.push(p);scene.tokens.set(ref,token);
    return p;
  }
  const source=add("Fighter",0,200,1),target=add("Boss",600,200,-1,3,2);
  const combat={id:id(),turns,combatant:source,turn:0,round:2,active:true,started:true,
    getFlag:(_,key)=>flags.get(key),update:vi.fn(async patch=>{
      for (const [key,value] of Object.entries(patch)) flags.set(key.slice(17),structuredClone(value));
      return combat;
    })};
  const gm={id:"gm",role:4,isGM:true,active:true},messages=new Map(),hooks={},socketHooks={},rolls=[];
  const settings={settlement:policy,labGM:gm.id,messageMode:"blind",flow:"auto"};
  const doc={createElement:()=>({ownerDocument:doc,children:[],dataset:{},style:{},
    append(...nodes){this.children.push(...nodes)},addEventListener(_,fn){this.click=fn},
    get lastElementChild(){return this.children.at(-1)}
  })};
  const notify={info:vi.fn(),warn:vi.fn(),error:vi.fn()};
  vi.stubGlobal("document",doc);
  vi.stubGlobal("CONST",{GRID_TYPES:{SQUARE:1},USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("Hooks",{on:(key,fn)=>{hooks[key]=fn;}});
  vi.stubGlobal("game",{user:gm,users:new Map([[gm.id,gm]]),combat,combats:[combat],scenes:{active:scene},messages,
    settings:{get:(_,key)=>settings[key],register:vi.fn()},socket:{connected:true,on:(key,fn)=>{socketHooks[key]=fn;}},
    i18n:{lang:"en",localize:k=>k}});
  const render=(m=[...messages.values()].at(-1))=>{
    const root=doc.createElement();
    hooks.renderChatMessageHTML(m,root);
    const all=n=>[n,...n.children.flatMap(all)];
    return Object.fromEntries(all(root).filter(n=>n.dataset.reborn).map(n=>[n.dataset.reborn,n.click]));
  };
  vi.stubGlobal("ui",{notifications:notify,chat:{updateMessage:async m=>render(m)},combat:{render:vi.fn()}});
  const confirm=vi.fn(async()=>true);
  vi.stubGlobal("foundry",{utils:{randomID:id,escapeHTML:String},applications:{api:{DialogV2:{confirm}}},
    documents:{ChatMessage:{create:vi.fn(async data=>{
      const m={...data,id:id(),author:gm,isContentVisible:true,getFlag:(s,k)=>data.flags[s]?.[k]};
      messages.set(m.id,m);
      return m;
    })}},dice:{Roll:class {
      constructor(formula){this.formula=formula;}
      async evaluate(){
        const [count,faces]=this.formula.split("d").map(Number);
        const values=Array(count).fill(faces===20?15:faces===100?65:4);
        rolls.push(this.formula);
        this.dice=[{faces,values}];this.total=values.reduce((a,b)=>a+b,0);
        return this;
      }
    }}});
  initCards();
  hooks.ready();
  const command=(kind,a=source,b=target)=>turnWrite(()=>runCommand(activeTurn(),kind,a.id,[b.id],"prone",1,"auto"));
  const cards=()=>[...privateLog].filter(([key])=>key.startsWith("card_")).map(([,value])=>JSON.parse(value));
  const aoo=()=>{combat.combatant=target;combat.turn=1;target.token.x=100;};
  return {source,target,add,scene,combat,flags,rolls,notify,settings,socketHooks,cards,render,confirm,command,aoo,messages};
}

it.each([[2,2],[3,3],[3,2]])("flanks opposite borders of a %i × %i Boss only when both attackers threaten", (w,h)=>{
  const {source,target,add,combat}=fixture();
  Object.assign(target.token,{x:100,width:w,height:h});
  const ally=add("Rogue",100+w*100,200,1);
  expect(tacticalModifiers(tactics(combat,source,target,50)).attack).toBe(2);
  expect(tacticalModifiers(tactics(combat,ally,target,50)).attack).toBe(2);
  ally.actor.system.battle.reach=ally.actor.system.battle.minimum=10;
  expect(tactics(combat,source,target,50).flank).toBe(false);
  ally.token.x+=100;
  expect(tactics(combat,source,target,50).flank).toBe(true);
  ally.token.elevation=5;
  expect(tactics(combat,source,target,50).flank).toBe(false);
});

it("uses the occupied cell for fractional tokens without granting zero-reach flanking",()=>{
  const {source,add}=fixture();
  const tiny=add("Tiny",25,225,1,0.5,0.5);
  tiny.actor.system.battle.reach=0;
  expect(footprint(tiny.token)).toEqual({x:0,y:200,width:1,height:1});
  expect(evidence(tiny.token,source.token)).toMatchObject({kind:"clear",feet:0});
  expect(rangedAttack(tiny.token,source.token)).toBe(false);
  expect(rangedAttack(source.token,tiny.token)).toBe(false);
  expect(threat(tiny.token,source.token)).toBe(false);
});

it("finds closest longer-reach landings, refuses backing out of minimum reach, and preserves the old route API",()=>{
  const size=100,from={x:0,y:200,width:2,height:2},target={x:800,y:200,width:3,height:2};
  expect(chargeStop(from,target,size,30,{reach:20,minimum:15})).toMatchObject({dx:1,dy:0,cells:3});
  expect(chargeStop({...from,x:500},target,size,30,{reach:20,minimum:15})).toBeNull();
  expect(chargePath({x:0,y:0},{x:400,y:0},100,30)).toMatchObject({dx:1,cells:3});
  expect(chargePath({x:0,y:0},{x:400,y:100},100,30)).toBeNull();
});

it("refuses a blocked nearest landing on the charger's second occupied row without spending",()=>{
  const {source,target,add,combat}=fixture();
  source.token.height=2;
  source.actor.system.battle.reach=10;
  source.actor.system.battle.minimum=10;
  expect(planCharge(activeTurn(),source,target).end).toEqual({x:400,y:200});
  add("Blocker",400,300,1);
  expect(()=>planCharge(activeTurn(),source,target)).toThrow("Terrain");
  expect(combat.update).not.toHaveBeenCalled();
});

it("commits charge movement once, recalculates the private card with original dice, and undoes only the strike",async()=>{
  const f=fixture();
  f.add("Boss",1000,400,-1);
  Object.assign(f.source.actor.system.battle,{reach:10,minimum:10});
  await f.command("rush");
  expect(f.source.token.x).toBe(400);
  expect(f.source.token.move).toHaveBeenCalledTimes(4);
  expect(f.target.actor.system.hp.value).toBe(30);
  expect(activeTurn().state.entries).toMatchObject([{kind:"charge",committed:true}]);
  expect(statuses(f.combat,f.source.id).has("charging")).toBe(true);
  const [record]=f.cards();
  expect(record.lines[0]).toMatchObject({label:expect.stringContaining(`Boss · ${f.target.token.id.slice(-4)}`),
    detail:expect.stringContaining("rush +2"),rolls:expect.stringContaining("d20 15")});
  const [whisper]=f.messages.values();
  expect(whisper.whisper).toEqual(["gm"]);
  expect(whisper.content).not.toMatch(/Boss|d20|15/);
  f.target.actor.system.ac=17;
  expect(f.render(whisper).applyCard).toBeUndefined();
  const dice=f.rolls.slice();
  await f.render(whisper).refreshCard();
  await f.render(whisper).applyCard();
  expect(f.rolls).toEqual(dice);
  expect(f.target.actor.system.hp.value).toBe(25);
  expect(events(f.combat).at(-1)).toMatchObject({kind:"rush",phase:"done",private:true});
  await f.render(whisper).undoCard();
  expect(f.target.actor.system.hp.value).toBe(30);
  expect(f.source.token.x).toBe(400);
  expect(statuses(f.combat,f.source.id).has("charging")).toBe(true);
  expect(f.render(whisper).applyCard).toBeUndefined();
  f.combat.round++;
  expect(statuses(f.combat,f.source.id).has("charging")).toBe(false);
});

it("allows a fresh charge after declining a reaction on the starting square",async()=>{
  const f=fixture();
  f.add("Guard",0,100,-1);
  f.confirm.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await f.command("rush");
  expect(f.source.token.x).toBe(0);
  expect(f.cards()).toEqual([]);
  expect(activeTurn().state.entries).toEqual([]);
  await f.command("rush");
  expect(f.cards()).toHaveLength(1);
  expect(f.source.token.x).toBe(500);
});
it("hands off from a threatened departure without rolling or refunding movement already taken",async()=>{
  const f=fixture();
  f.target.actor.system.battle.reach=10;
  f.confirm.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await f.command("rush");
  expect(f.source.token.x).toBe(400);
  expect(f.rolls).toEqual([]);
  expect(f.cards()[0].state).toBe("manual");
  expect(activeTurn().state.entries).toMatchObject([{kind:"charge",committed:true}]);
  expect(statuses(f.combat,f.source.id).has("charging")).toBe(true);
});

it("uses card auto mode for an out-of-turn AoO, does not spend the actor's standard action, and refuses replay after undo",async()=>{
  const f=fixture("auto");
  f.aoo();
  await f.command("aoo");
  const e=events(f.combat).at(-1);
  expect(e).toMatchObject({kind:"aoo",source:f.source.id,phase:"done",opportunity:expect.any(String),ranged:false});
  expect(f.target.actor.system.hp.value).toBe(25);
  expect(opportunities(f.combat,f.source)).toHaveLength(1);
  expect(activeTurn().state.entries).toEqual([]);
  await turnWrite(()=>reverse(f.combat,e.id));
  expect(opportunities(f.combat,f.source)).toHaveLength(0);
  expect(f.target.actor.system.hp.value).toBe(30);
  const n=f.rolls.length;
  await expect(f.command("aoo")).rejects.toThrow("Conflict");
  expect(f.rolls).toHaveLength(n);
});

it("preserves the hit-triggered free trip on the AoO card even in auto mode",async()=>{
  const f=fixture("auto");
  f.aoo();
  const scheme=attackScheme.parse({id:"T".repeat(16),name:"Trip blade",style:"main",ability:"manual",
    bonus:7,count:1,faces:6,flat:1,threshold:20,multiplier:2,reach:5,minimum:5,range:0,type:"slashing",
    enhancement:0,tags:[],parts:[],trip:true});
  f.source.actor.system.loadout={...defaultLoadout,profiles:[scheme],active:scheme.id};
  await f.command("aoo");
  expect(events(f.combat)).toEqual([]);
  await f.render().trip();
  expect(f.cards()[0].original[0].rolls).toContain("Trip d20 15");
  await f.render().applyCard();
  expect(statuses(f.combat,f.target.id).has("prone")).toBe(true);
  expect(opportunities(f.combat,f.source)).toHaveLength(1);
  await turnWrite(()=>reverse(f.combat,events(f.combat).at(-1).id));
  expect(statuses(f.combat,f.target.id).has("prone")).toBe(false);
  expect(opportunities(f.combat,f.source)).toHaveLength(0);
  expect(f.target.actor.system.hp.value).toBe(30);
});

it("freezes an unapproved AoO after reconnect without allowing another roll for the same opening",async()=>{
  const f=fixture();
  f.aoo();
  await f.command("aoo");
  const stale=f.render().applyCard;
  f.socketHooks.disconnect();
  await stale();
  expect(f.notify.error).toHaveBeenCalled();
  expect(events(f.combat)).toEqual([]);
  expect(f.target.actor.system.hp.value).toBe(30);
  expect(f.cards()[0].original[0].rolls).toContain("d20 15");
  await expect(f.command("aoo")).rejects.toThrow("Conflict");
});

it("does not revive an old AoO card when the target leaves and returns to the same square",async()=>{
  const f=fixture();
  f.aoo();
  await f.command("aoo");
  const stale=f.render().applyCard;
  await f.target.token.move({x:200,y:200});
  await f.target.token.move({x:100,y:200});
  const current=f.render();
  expect(current.applyCard).toBeUndefined();
  expect(current.refreshCard).toBeUndefined();
  await stale();
  expect(f.notify.error).toHaveBeenCalled();
  expect(events(f.combat)).toEqual([]);
});
