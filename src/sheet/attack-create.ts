import { z } from "zod";
import { stamp, type Actor } from "../character/actor";
import { appendAttack, editScheme, nameOf } from "../character/loadout";
import { stature } from "../character/stature";
import { itemView } from "../content/view";
import { ensureSettled } from "../economy/ledger";
import { requireDirector, writerEpoch } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { disclosed } from "../library";
import { pick, type PickRow } from "../picker";
import { attackScheme, defaultLoadout, loadout, materials, strengthDamage, type Scheme } from "../rules/loadout";
import { resizeDice } from "../rules/size";
import { confirm } from "../spells/display";
import { playMode } from "../ux/exploration";
import { encounterEpoch, registerRequest, sendRequest, type Review } from "../ux/requests";
import { say } from "../ux/settings";
import { equippedWeapon, ammoType } from "./attack-ammo";

type Item=foundry.documents.Item;
const presets=[
  ["bite","啃咬","Bite",6,"piercing","natural"],
  ["claw","爪抓","Claw",4,"slashing","natural"],
  ["slam","挥击","Slam",4,"bludgeoning","natural"],
  ["tail","尾扫","Tail slap",6,"bludgeoning","secondary"],
  ["gore","抵撞","Gore",6,"piercing","natural"]
] as const;
const id=z.string().regex(/^[A-Za-z0-9]{16}$/);
const choice=z.discriminatedUnion("kind",[
  z.strictObject({kind:z.literal("weapon"),item:id}),
  z.strictObject({kind:z.literal("natural"),key:z.enum(["bite","claw","slam","tail","gore"])}),
  z.strictObject({kind:z.literal("custom"),scheme:attackScheme.refine(s=>!s.group && !s.routine &&
    !s.fxPreset && !/[<>\p{C}]/u.test(s.name))})
]);
const request=z.strictObject({actor:id,revision:z.string().length(64),choice});
type Choice=z.infer<typeof choice>;
const title=()=>say("添加攻击动作","Add attack");
const kind="addAttack";
const revision=(a:Actor)=>digest([a.uuid,a._stats?.modifiedTime,encounterEpoch(),writerEpoch(),stamp(a)]);

function check(a:Actor,user:LabUser) {
  if (!a || a.isToken || a.visible===false || !a.isOwner || game.actors.get(a.id)!==a ||
      !["character","npc"].includes(a.type) || a.system.venue && a.system.venue!=="none" ||
      !a.testUserPermission(user,"OWNER") || a.system.activePolymorph?.mechanics || playMode(a)!=="free" ||
      !user.isGM && (!disclosed(a,user) || a.system.masterLink || a.system.bond)) throw new LabError("Blocked");
  if (loadout.parse(a.system.loadout??defaultLoadout).profiles.length>=20) throw new LabError("Blocked");
}

function generated(a:Actor,source:Exclude<Choice,{kind:"custom"}>,user:LabUser,key:string) {
  const body=stature(a);
  if (body.conflict) throw new LabError("Manual");
  const base=body.original;
  const stats=(style:Scheme["style"],bonus=0,flat=0)=>{
    const ability=style==="bow"?"dex":"str";
    if (a.system.build) return {ability,bonus,flat,strengthDamage:true,...(style==="bow" && {compositeCap:0})};
    // Fixed cards store base totals. Only use raw scores here: preparation applies temporary deltas.
    const score=a.system.npcScores?.[ability],str=a.system.npcScores?.str;
    const hit=score==null?a.toObject().system.attack.base:
      (a.system.loadout?.bab??0)+Math.floor((score-10)/2)+base.attack;
    return {ability,bonus:hit+bonus,flat:flat+(str==null?0:strengthDamage(style,Math.floor((str-10)/2)))};
  };
  const common={id:key,threshold:20,multiplier:2,reach:5,minimum:5,range:0,enhancement:0,tags:[],parts:[]};
  if (source.kind==="natural") {
    const [,cn,en,faces,type,style]=presets.find(p=>p[0]===source.key)!;
    const dice=resizeDice(1,faces,4,base.index);
    if (dice.faces<2) throw new LabError("Manual");
    return {scheme:attackScheme.parse({...common,...dice,name:say(cn,en),style,type,
      ...stats(style,style==="secondary"?-5:0),...(source.key==="claw" && {also:"bludgeoning"})}),note:""};
  }
  const item=a.items.get(source.item);
  const d=item && equippedWeapon(a,item,user);
  if (!item || !d || a.system.loadout?.profiles.some(p=>p.id===item.id)) throw new LabError("Conflict");
  const style=d.grip??"main",enhancement=d.enhancement??0;
  const material=d.material?.trim()??"";
  const aliases:Record<string,string>={"寒铁":"coldIron","冷铁":"coldIron","精金":"adamantine","银":"silver",
    "银质":"silver","炼金银":"silver","alchemicalsilver":"silver"};
  const normalized=material.toLowerCase().replace(/[\s_-]/g,"");
  const tags=materials.filter(m=>["silver","coldIron","adamantine"].includes(m) &&
    (m===aliases[normalized] || m.toLowerCase()===normalized));
  const ammo=ammoType(item,d);
  const reach=style==="bow" && !d.reach?5:d.reach??5;
  const scheme=attackScheme.safeParse({...common,id:item.id,group:`weapon_${item.id}`,style,
    name:itemView(item).name.slice(0,60),count:d.count,faces:d.faces,type:d.physical,
    threshold:d.threshold??20,multiplier:d.multiplier??2,reach,minimum:reach===10?10:5,range:d.range??0,
    enhancement,tags,...stats(style,Number(!!d.masterwork && !enhancement),d.flat)});
  if (!scheme.success) throw new LabError("Manual");
  return {scheme:scheme.data,note:ammo,manual:material && !tags.length?`${material} · ${say("材质手裁","Manual material")}`:""};
}

function summary(s:Scheme) {
  const signed=(value:number)=>value<0?String(value):`+${value}`;
  const flags=[s.strengthDamage && `STR${s.compositeCap==null?"":` ≤ ${s.compositeCap}`}`,
    s.composite && say("复合弓","Composite bow"),s.soleNatural!=null &&
      (s.soleNatural?say("唯一天生攻击","Sole natural"):say("多种天生攻击","Multiple naturals")),
    s.weaponSize,s.trip && say("附赠摔绊","Free trip"),...s.tags.map(nameOf)].filter(Boolean);
  return [
    `${nameOf(s.style)} · ${nameOf(s.ability)} ${signed(s.bonus)} · ${say("增强","Enhancement")} ${signed(s.enhancement)}`,
    `${s.count}d${s.faces}${signed(s.flat)} ${nameOf(s.type)}${s.also?` + ${nameOf(s.also)}`:""} · ${s.threshold}–20/×${s.multiplier}`,
    `${say("触及","Reach")} ${s.minimum}–${s.reach} ft · ${say("射程","Range")} ${s.range} ft`,
    ...s.parts.map(p=>`${p.count}d${p.faces}${signed(p.flat)} ${nameOf(p.type)}`),flags.join(" · ")
  ].filter(Boolean).join("\n");
}

async function settle(data:unknown,review?:Review,verifySheet?:()=>void) {
  requireDirector();
  const row=request.parse(data),a=game.actors.get(row.actor),user=review?.user??game.user;
  if (!a) throw new LabError("Conflict");
  const expected=stamp(a),key=foundry.utils.randomID();
  const read=()=>{
    verifySheet?.();
    review?.verify();
    requireDirector();
    check(a,user);
    if (revision(a)!==row.revision) throw new LabError("Conflict");
    if (row.choice.kind==="custom") return {scheme:{...row.choice.scheme,id:key},note:""};
    return generated(a,row.choice,user,key);
  };
  const result=read(),{scheme:s,note}=result;
  const manual="manual" in result?result.manual:"";
  if ((review || !a.system.build || manual) && !await confirm(title(),[
    `${user.name} · ${a.name} → ${s.name}`,summary(s),
    !a.system.build?say("固定卡：请核对基础命中、力量伤害与多打。","Fixed card: verify base attack, STR damage and iteratives."):"",
    note,manual
  ].filter(Boolean).join("\n"))) return;
  await ensureSettled();
  await appendAttack(a,expected,s,()=>{
    if (JSON.stringify(read())!==JSON.stringify(result)) throw new LabError("Conflict");
  },review?.message.id);
}
registerRequest(kind,settle,false);

export async function addAttack(actor:Actor,item?:Item,verifySheet?:()=>void):Promise<void> {
  const user=game.user;
  check(actor,user);
  if (user.isGM) requireDirector();
  const before=revision(actor);
  const verify=()=>{
    verifySheet?.();
    check(actor,user);
    if (user!==game.user || revision(actor)!==before) throw new LabError("Conflict");
  };
  const weapons=new Set<string>();
  const rows:PickRow[]=[];
  for (const i of item?[item]:actor.items) {
    const d=equippedWeapon(actor,i,user);
    if (!d || actor.system.loadout?.profiles.some(p=>p.id===i.id)) continue;
    weapons.add(i.id);
    const view=itemView(i);
    const supported=!!d.count && !!d.faces && !!d.physical && d.multiplier!==0;
    rows.push({id:i.id,label:view.name,aliases:view.aliases,group:say("已装备武器","Equipped weapons"),
      disabled:!supported,detail:!supported?say("伤害未建模，需手裁","Damage requires manual review"):
        [`${d.count}d${d.faces}`,`${d.threshold??20}–20/×${d.multiplier??2}`,nameOf(d.grip??"main"),
        d.material,ammoType(i,d)].filter(Boolean).join(" · ")});
  }
  if (item && !weapons.has(item.id)) throw new LabError("Blocked");
  const base=stature(actor).original.index;
  for (const [key,cn,en,faces,,style] of presets) {
    const dice=resizeDice(1,faces,4,base);
    rows.push({id:key,label:say(cn,en),aliases:[cn,en],group:say("天生武器","Natural attacks"),
      detail:`${nameOf(style)} · ${dice.count}d${dice.faces}`,disabled:dice.faces<2});
  }
  rows.push({id:"custom",label:say("空白自定义","Custom attack"),aliases:["自定义","Custom"],group:say("自定义","Custom")});
  const selected=item?.id??(await pick({title:title(),rows}))?.id;
  if (!selected) return;
  verify();
  let source:Choice;
  if (selected==="custom") {
    const scheme=await editScheme(actor);
    if (!scheme) return;
    verify();
    if (user.isGM) {
      await appendAttack(actor,stamp(actor),scheme,verify);
      return;
    }
    source=choice.parse({kind:"custom",scheme});
  } else if (weapons.has(selected)) {
    source={kind:"weapon",item:selected};
  } else {
    if (item) throw new LabError("Blocked");
    source=choice.parse({kind:"natural",key:selected});
  }
  const row=request.parse({actor:actor.id,revision:before,choice:source});
  if (user.isGM) return settle(row,undefined,verify);
  const name=source.kind==="custom"?source.scheme.name:rows.find(r=>r.id===selected)?.label;
  await sendRequest(kind,row,`${actor.name} · ${title()} · ${name}`);
}
