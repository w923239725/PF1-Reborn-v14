// Isolated Foundry test copy only. All commerce and wear actions go through the normal UI.
import { advance, derive } from "../src/character/rules";
import { drop, until, wait, ok, click, dialog } from "./p7a-lab.mjs";
export {until,wait,ok,click,dialog};

const scope="pf1-reborn",name="CRB-2 · 海灯",vendor="CRB-2 · 行商";
export const actor=()=>game.actors.getName(name);
export const shop=()=>game.actors.getName(vendor);
export const read=()=>game.system.api.v1.getActorSummary(actor().id);
export const find=id=>actor().items.find(i=>i.system.contentId===id);
export const ids=["weapon-longsword","armor-chainmail","shield-heavy-steel","supply-alchemists-fire",
  "gear-backpack","magic-ring-of-protection-1","magic-ring-of-protection-3","magic-cloak-of-resistance-2",
  "magic-amulet-of-natural-armor-2","magic-belt-of-giant-strength-4"];

export async function prepare(ack) {
  if (ack!=="ISOLATED-CRB2" || !game.user.isGM || game.world.id!=="reborn-lab" || !/^0\.18\.\d+$/.test(game.system.version) ||
      game.settings.get(scope,"labGM")!==game.user.id || actor() || shop()) throw Error("Fresh isolated GM copy required");
  const rows=await game.packs.get(scope+".content").getDocuments();
  const index=new Map(rows.map(r=>[r.system.contentId,r]));
  for (const id of [...ids,"armor-breastplate","gear-pearl-one","gear-club","gear-leather"])
    if (index.get(id)?.type!=="gear") throw Error(`Missing item: ${id}`);
  let build={version:1,race:"human",flexible:"int",scores:{str:14,dex:18,con:12,int:14,wis:12,cha:10},steps:[]};
  for (let i=1;i<=5;i++) build=advance(build,{job:"wizard",die:i===1?6:4,variants:[],choice:i===1?"object":"",
    feats:i===5?["craftArms"]:[],ranks:{},...(i===4 && {boost:"int"})});
  const player=game.users.find(u=>!u.isGM);
  const pc=await Actor.create({name,type:"character",ownership:{default:0,[player.id]:3},prototypeToken:{actorLink:true,hidden:false},
    system:{build,hp:{value:derive(build).values.hp},wallet:{pp:100,gp:0,sp:0,cp:0}}});
  // AoN Rules ID 362: stock is already masterwork at purchase, not a free conversion.
  const base=index.get("armor-breastplate").toObject();
  const store=await Actor.create({name:vendor,type:"npc",ownership:{default:2},prototypeToken:{hidden:false},
    system:{venue:"shop"},items:[{type:"gear",name:"CRB-2 · Masterwork breastplate",
      system:{...base.system,price:base.system.price+15000,penalty:base.system.penalty-1}}]});
  for(const key of ["crafting","economy"]) await game.settings.set(scope,key,true);
  await game.settings.set(scope,"externalTrade",false);
  await pc.sheet.render({force:true});
  return {id:pc.id,shop:store.id,stock:store.items.contents[0].id,gear:rows.filter(r=>r.type==="gear").length};
}
export async function add(...keys) {
  for(const key of keys) await drop(key,false,actor());
  return actor().items.size;
}
export async function panel(key) {
  const a=actor();
  if (!a.sheet.rendered) await a.sheet.render({force:true});
  const el=await until(()=>a.sheet.element.querySelector(`[data-dashboard-panel="${key}"]`),key);
  if (!el.open) { el.open=true;await wait(200); }
  return el;
}
export async function wear(id) {
  const item=find(id),prior=item.system.equipped;
  const el=await panel("gear");
  await click(el.querySelector(`[data-dashboard-item="${item.id}"] [data-dashboard-action=wear]`));
  await until(()=>item.system.equipped!==prior,id);
  return item.system.equipped;
}
export async function market(key) {
  await panel("tools");
  await click(actor().sheet.element.querySelector(`[data-economy="${key}"]`));
  return until(()=>dialog()?.innerText,key);
}
export async function load() {
  const hero=await panel("hero");
  return [...hero.querySelectorAll(".reborn-hero strong, .reborn-hero small")].map(e=>e.innerText).filter(s=>/lb|ACP/.test(s));
}
