// Development only. Bundle into the isolated world's system folder; never ship in the ZIP.
import { advance, dice, derive } from "../src/character/rules";
import { drop, control, ok, wait, until } from "./p7a-lab.mjs";
export {ok, wait};
const k="pf1-reborn", name="CRB-1 · 星穹";
export const pc=()=>game.actors.getName(name);
export const read=()=>game.system.api.v1.getActorSummary(pc().id);
export async function prepare(ack) {
  if (ack!=="ISOLATED-CRB1" || game.world.id!=="reborn-lab" || !game.system.version.startsWith("0.17.") ||
      !game.user.isGM || pc()) throw Error("Fresh isolated copy required");
  const rows=await game.packs.get(k+".content").getDocuments();
  const ids=new Set(rows.map(v=>v.system.contentId));
  for (const id of ["race-dwarf","class-wizard","class-cleric","class-paladin","trait-omen","trait-bully",
    "trait-fast-talker","greatFortitude","acrobatic","empowerSpell","skill-perform-dance"]) if (!ids.has(id)) throw Error(id);
  const player=game.users.find(u=>!u.isGM);
  let build={version:1,race:"dwarf",flexible:"int",scores:{str:14,dex:12,con:12,int:16,wis:14,cha:16},steps:[]};
  for (const [job,levels] of [["wizard",8],["cleric",8],["paladin",4]]) {
    for (let n=1;n<=levels;n++) {
      const first=job==="wizard" && n===1;
      build=advance(build,{job,die:first?dice[job]:dice[job]/2+1,choice:first?"object":"",
        ...(first && {specialist:true}),...((build.steps.length+1)%4===0 && {boost:"int"}),
        feats:[],variants:[],ranks:{}});
    }
  }
  const a=await Actor.create({name,type:"character",system:{build,hp:{value:derive(build).values.hp-4}},
    ownership:{default:0,[player.id]:3},prototypeToken:{actorLink:true,hidden:false}});
  await a.sheet.render({force:true});
  return {id:a.id,count:ids.size,fort:read().saves.fort,intimidate:read().skills.intimidate};
}
export async function add(...ids) {
  for (const id of ids) await drop(id.replace(/^=/,""),id.startsWith("="),pc());
  return read().items.map(i=>i.contentId);
}
export async function choose(job,path,second) {
  await control(`class-${job}`,"classPaths",pc());
  await ok({path,...(second && {second})});
  await until(()=>pc().items.find(i=>i.system.contentId===`class-${job}`).system.path===path,"path");
  return balances();
}
export const balances=()=>Object.fromEntries(read().resources.map(r=>[r.key,r.remaining]));
export async function debit(key,amount=1,undo=false) {
  const root=pc().sheet.element.querySelector("[data-catalog-panel]");
  root.open=true;
  const row=root.querySelector(`[data-pool="crb-${key}"]`);
  const before=balances()[`crb-${key}`];
  if (!undo && amount!==1) row.querySelector("input").value=String(amount);
  row.querySelector(`[data-reborn=${undo?"undoPool":"spendPool"}]`).click();
  await until(()=>balances()[`crb-${key}`]===before+(undo?amount:-amount),"receipt");
  await wait(300);
  return balances()[`crb-${key}`];
}
