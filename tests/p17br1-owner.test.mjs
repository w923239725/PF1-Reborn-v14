import { afterEach, expect, it, vi } from "vitest";
import { stamp } from "../src/character/actor";
import { bind, initDaily } from "../src/character/lifecycle";
import { deriveLink, setMaster, syncFollower } from "../src/core/followers";
import { initialSurvival } from "../src/depth/rules";

const id=n=>String(n).padStart(16,"0"),scope="pf1-reborn";
const choice=(master,kind="familiar")=>({master:master.id,kind,offset:0,growth:7,evolutionPoints:0});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});

function fixture() {
  vi.useFakeTimers();
  const gm={id:id(1),isGM:true,active:true,role:4},oldOwner={id:id(2)},newOwner={id:id(3)};
  const observer={id:id(4)},otherGM={id:id(5),isGM:true,active:true,role:3};
  const users=new Map([gm,oldOwner,newOwner,observer,otherGM].map(u=>[u.id,u]));
  const hooks=new Map();
  const fire=(key,...args)=>{for (const fn of hooks.get(key)??[]) fn(...args);};
  const docs=new Map(),messages=new Map();
  const settings={labGM:gm.id,summons:[]};
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("game",{ready:true,socket:{connected:true,on:(key,fn)=>hooks.set(`socket:${key}`,[fn])},user:gm,users,actors:{
    get:key=>docs.get(key),[Symbol.iterator]:()=>docs.values()
  },scenes:[],combats:[],messages,settings:{register:vi.fn(),get:(_,key)=>settings[key]},i18n:{lang:"en",localize:k=>k}});
  vi.stubGlobal("Hooks",{on(key,fn){hooks.set(key,[...(hooks.get(key)??[]),fn]);}});
  vi.stubGlobal("ui",{notifications:{error:vi.fn()}});
  const input=vi.fn(async()=>({kind:"companion",growth:"7"}));
  vi.stubGlobal("foundry",{utils:{escapeHTML:s=>s},applications:{api:{DialogV2:{input}}}});

  function actor(n,type,ownership,system={}) {
    const a={id:id(n),uuid:`Actor.${id(n)}`,name:`Actor ${n}`,type,ownership,isToken:false,isOwner:true,visible:true,items:[],sheet:{render:vi.fn()},
      prototypeToken:{hidden:false},system:{venue:"none",hp:{value:8,max:20,temp:0},masterLink:null,bond:null,
        magic:{},wallet:{gp:0,sp:0,pp:0,cp:0},timed:{entries:[]},battle:{level:5},nonlethal:0,
        survival:structuredClone(initialSurvival),...system},
      testUserPermission(user,permission) {
        const level=this.ownership[user.id];
        return !!user.isGM || (level==null || level<0?this.ownership.default:level)>=(permission==="OWNER"?3:2);
      },
      toObject(){return structuredClone({ownership:this.ownership,system:this.system});},
      update:vi.fn(async patch=>{
        for (const [path,value] of Object.entries(patch)) {
          const keys=path.split("."),key=keys.pop();
          let obj=a;
          for (const k of keys) obj=obj[k]??={};
          if (key.startsWith("-=")) delete obj[key.slice(2)];
          else obj[key.replace(/^==/,"")]=structuredClone(value);
        }
        fire("updateActor",a,patch);
        return a;
      })};
    docs.set(a.id,a);
    return a;
  }
  const first=actor(10,"character",{default:0,[oldOwner.id]:3,[observer.id]:2}),second=actor(11,"character",{default:0,[newOwner.id]:3});
  const pet=(n,system={},ownership={default:2,[oldOwner.id]:3,[observer.id]:2,[otherGM.id]:1})=>actor(n,"npc",ownership,system);
  const bondMaster=()=>{
    first.system.build={version:1,race:"human",flexible:"wis",scores:{str:12,dex:12,con:12,int:12,wis:16,cha:12},
      steps:Array.from({length:5},(_,i)=>({job:"druid",die:8,ranks:{},feats:[],variants:[],choice:i?"":"animal"}))};
    return first;
  };
  return {gm,oldOwner,newOwner,observer,otherGM,first,second,pet,bondMaster,docs,fire};
}

it("replaces native player ownership in the binding, change of master, and unlink writes",async()=>{
  const {first,second,pet,oldOwner,newOwner,observer,otherGM}=fixture();
  const a=pet(12);
  await setMaster(a,stamp(a),choice(first));
  expect(a.ownership).toEqual({default:0,[oldOwner.id]:3,[otherGM.id]:1});
  expect(a.testUserPermission(observer,"OBSERVER")).toBe(false);
  await setMaster(a,stamp(a),choice(second));
  expect(a.ownership).toEqual({default:0,[newOwner.id]:3,[otherGM.id]:1});
  expect(a.testUserPermission(oldOwner,"OWNER")).toBe(false);
  expect(a.update).toHaveBeenLastCalledWith(expect.objectContaining({
    "system.==masterLink":expect.objectContaining({master:second.id}),"==ownership":a.ownership
  }));
  await setMaster(a,stamp(a),null);
  expect(a.system.masterLink).toBeNull();
  expect(a.ownership).toEqual({default:0,[otherGM.id]:1});
  expect(a.testUserPermission(otherGM,"OWNER")).toBe(true);
});

it("reconciles an unchanged link when native master ownership is reassigned, without changing vitals",async()=>{
  const {first,pet,oldOwner,newOwner,observer,otherGM}=fixture();
  const link=deriveLink(first,choice(first)),a=pet(12,{masterLink:link});
  first.ownership={default:3,[oldOwner.id]:2,[observer.id]:2};
  const before=structuredClone(a.system);
  await syncFollower(a);
  expect(a.ownership).toEqual({default:0,[newOwner.id]:3,[otherGM.id]:1});
  expect(a.testUserPermission(observer,"OBSERVER")).toBe(false);
  expect(a.system).toEqual(before);
  a.update.mockClear();
  await syncFollower(a);
  expect(a.update).not.toHaveBeenCalled();
});

it("revokes immediately in combat, defers grants and blocks manual rebinding",async()=>{
  const {first,second,pet,oldOwner,newOwner,otherGM,fire}=fixture();
  const link=deriveLink(first,choice(first)),a=pet(12,{masterLink:link},{default:0,[oldOwner.id]:3,[otherGM.id]:1});
  initDaily();
  game.combats=[{started:true,turns:[{actor:first},{actor:a}]}];
  first.ownership[oldOwner.id]=2;
  first.ownership[newOwner.id]=3;
  fire("updateActor",first,{ownership:first.ownership});
  await vi.advanceTimersByTimeAsync(0);
  expect(a.ownership).toEqual({default:0,[otherGM.id]:1});
  expect(a.system.masterLink).toEqual(link);
  await expect(setMaster(a,stamp(a),choice(second))).rejects.toMatchObject({code:"Blocked"});
  await expect(setMaster(a,stamp(a),null)).rejects.toMatchObject({code:"Blocked"});
  game.combats=[];
  fire("deleteCombat");
  await vi.advanceTimersByTimeAsync(100);
  expect(a.ownership).toEqual({default:0,[newOwner.id]:3,[otherGM.id]:1});
});

it("reconciles native changes to an existing legacy bond without managing standalone NPCs",async()=>{
  const {first,second,pet,oldOwner,newOwner,bondMaster,fire}=fixture();
  bondMaster();
  second.system.build=structuredClone(first.system.build);
  const a=pet(12,{bond:{master:first.id,rank:5}},{default:0,[oldOwner.id]:3});
  const standalone=pet(13),original=structuredClone(standalone.ownership);
  initDaily();
  fire("ready");
  await vi.advanceTimersByTimeAsync(100);
  await a.update({"system.bond.master":second.id});
  await vi.advanceTimersByTimeAsync(100);
  expect(a.ownership).toEqual({default:0,[newOwner.id]:3});
  await a.update({"system.bond":null});
  await vi.advanceTimersByTimeAsync(100);
  expect(a.ownership).toEqual({default:0});
  expect(standalone.ownership).toEqual(original);
});

it("updates an existing legacy companion at unchanged rank on reconnect and deletes stale owners",async()=>{
  const {first,pet,bondMaster,oldOwner,newOwner,observer,docs,fire}=fixture();
  bondMaster();
  const bond={master:first.id,rank:5},a=pet(12,{bond},{default:3,[oldOwner.id]:3,[observer.id]:2});
  initDaily();
  await bind(first);
  expect(a.ownership).toEqual({default:0,[oldOwner.id]:3});
  expect(a.sheet.render).toHaveBeenCalledWith({force:true});

  game.socket.connected=false;
  await first.update({"==ownership":{default:0,[newOwner.id]:3}});
  await vi.advanceTimersByTimeAsync(100);
  expect(a.testUserPermission(oldOwner,"OWNER")).toBe(true);
  game.socket.connected=true;
  fire("userConnected",game.user,true);
  await vi.advanceTimersByTimeAsync(100);
  expect(a.ownership).toEqual({default:0,[newOwner.id]:3});
  expect(a.system.bond).toEqual(bond);

  game.socket.connected=false;
  await a.update({"==ownership":{default:0,[oldOwner.id]:3}});
  await vi.advanceTimersByTimeAsync(100);
  game.socket.connected=true;
  fire("socket:connect");
  await vi.advanceTimersByTimeAsync(100);
  expect(a.ownership).toEqual({default:0,[newOwner.id]:3});

  game.users.delete(newOwner.id);
  fire("deleteUser",newOwner);
  await vi.advanceTimersByTimeAsync(100);
  expect(a.ownership).toEqual({default:0});
  game.users.set(newOwner.id,newOwner);
  fire("createUser",newOwner);
  await vi.advanceTimersByTimeAsync(100);
  expect(a.testUserPermission(newOwner,"OWNER")).toBe(true);

  docs.delete(first.id);
  fire("deleteActor",first);
  await vi.advanceTimersByTimeAsync(100);
  expect(a.ownership).toEqual({default:0});
  expect(a.system.bond).toEqual({...bond,suspended:true});
});

it("drops native access when deleting a master during combat without advancing the follower",async()=>{
  const {first,pet,oldOwner,docs,fire}=fixture();
  const link=deriveLink(first,choice(first)),a=pet(12,{masterLink:link},{default:0,[oldOwner.id]:3});
  initDaily();
  game.combats=[{started:true,turns:[{actor:first},{actor:a}]}];
  docs.delete(first.id);
  fire("deleteActor",first);
  await vi.advanceTimersByTimeAsync(0);
  expect(a.ownership).toEqual({default:0});
  expect(a.system.masterLink).toEqual(link);
  game.combats=[];
  fire("deleteCombat");
  await vi.advanceTimersByTimeAsync(100);
  expect(a.system.masterLink).toMatchObject({suspended:true,master:first.id});
});

it("does not give a submitter ownership of the requested master or follower to make approval pass",async()=>{
  const {gm,first,second,pet,oldOwner,newOwner}=fixture();
  const a=pet(12,{masterLink:deriveLink(first,choice(first))},{default:0,[oldOwner.id]:3});
  const m={id:id(42),author:oldOwner,isContentVisible:true,whisper:[gm.id,oldOwner.id],
    getFlag:(ns,k)=>ns===scope && k==="linkRequest"?a.id:undefined};
  game.messages.set(m.id,m);
  await expect(setMaster(a,stamp(a),choice(second),m)).rejects.toMatchObject({code:"Blocked"});
  first.ownership[oldOwner.id]=2;
  first.ownership[newOwner.id]=3;
  await expect(setMaster(a,stamp(a),null,m)).rejects.toMatchObject({code:"Blocked"});
  expect(a.update).not.toHaveBeenCalled();
  await syncFollower(a);
  expect(a.testUserPermission(oldOwner,"OWNER")).toBe(false);
  expect(a.testUserPermission(newOwner,"OWNER")).toBe(true);
});
