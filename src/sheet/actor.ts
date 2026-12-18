import { character, designated, label, stamp, type Actor } from "../character/actor";
import { defenseBadges, sheetBreakdowns, type Stat } from "../character/breakdown";
import { threshold } from "../character/experience";
import { manualHD } from "../character/daily";
import { ages, alignments, maneuverability, profileLabel, profileView } from "../character/profile";
import { canEditProfile, profileActions } from "../character/profile-panel";
import { abilities, jobs } from "../character/rules";
import { rest, restManual } from "../character/sheet";
import { drainedLevels, linkedReach, stature } from "../character/stature";
import { overrideStats, revert, wizard } from "../character/wizard";
import { canUpgrade } from "../character/birth";
import { sealedLocaleItem } from "../content/actor-locale";
import { itemView, readableItem } from "../content/view";
import { openGuard } from "../defense/guard-panel";
import { openDepth } from "../depth/panel";
import { openCamp } from "../depth/camp-panel";
import { catalogById } from "../content/catalog";
import { extension } from "../governance/registry";
import { damagePenalty } from "../depth/rules";
import { modifiers } from "../depth/service";
import { wounds } from "../depth/wounds";
import { design } from "../economy/panel";
import { visit } from "../economy/shop/panel";
import { scope, writerEpoch } from "../lab/authority";
import { readyForPrivate } from "../lab/private-events";
import { LabError } from "../lab/settlement";
import { openLibrarySearch, searchable } from "../library";
import { openParty } from "../quarter/panel";
import { labels } from "../rules/size";
import { esc } from "../spells/display";
import { explore, playMode } from "../ux/exploration";
import { say } from "../ux/settings";
import { adjustWounds, healthControl, tokenHealthControl, undoVital } from "../ux/vitals";
import { combatWidgets } from "./combat";
import type { Cell, Cells, SheetContext, SheetRow, WidgetData } from "./contract";
import { armorFailure, inventoryWidgets } from "./inventory";
import { featuresWidget, signed, skillsWidget, text } from "./progression";
import { spellWidgets } from "./spells";

export type Source=foundry.applications.sheets.ActorSheetV2 & {isEditable?:boolean};
export type Model=Record<string,WidgetData>;
export function hasAccess(a:Actor) {
  if (!game.ready || !["npc","character","loot"].includes(a.type) || !searchable(a) ||
      !game.user.isGM && (a.token?.hidden || a.type!=="loot" && (!a.isOwner || !a.testUserPermission(game.user,"OWNER")))) return false;
  return a.isToken?!!a.token && a.token.actor===a && a.token.parent.tokens.get(a.token.id)===a.token:
    game.actors.get(a.id)===a || !!Reflect.get(a,"pack");
}
const readable=(a:Actor)=>[...a.items].filter(i=>i.parent===a && readableItem(i) &&
  (game.user.isGM || !Reflect.get(i.system,"private") && !Reflect.get(i.system,"secret")));
function context(sheet:Source,refresh:()=>void,current:()=>boolean):SheetContext {
  const a=sheet.actor,viewer=game.user,mode=playMode(a),items=readable(a);
  const writable=()=>sheet.isEditable!==false && a.isOwner && a.testUserPermission(viewer,"OWNER") &&
    (a.isToken || game.actors.get(a.id)===a);
  const director=()=>designated() && viewer.role===CONST.USER_ROLES.GAMEMASTER && game.socket.connected;
  const editable=writable(),gm=editable && director();
  const revision=()=>JSON.stringify([writerEpoch(),a._stats?.modifiedTime,game.combat?.id,game.combat?.round,
    game.combat?.turn,game.time.worldTime,stamp(a)]);
  const initial=revision();
  const verify=()=>{
    if (!current() || game.user!==viewer || sheet.actor!==a || !hasAccess(a) || writable()!==editable ||
        (editable && director())!==gm || playMode(a)!==mode || initial!==revision())
      throw new LabError("Conflict");
    const next=readable(a);
    if (items.length!==next.length || items.some((i,n)=>next[n]!==i)) throw new LabError("Conflict");
  };
  const hero=a.system.build?character(a):undefined;
  const breakdowns=a.type==="loot"?undefined:sheetBreakdowns(a,hero);
  const effects=a.type==="loot" || game.combat?.started && !readyForPrivate(game.combat)?undefined:modifiers(a,true);
  return {actor:a,viewer,hero,breakdowns,effects,items,mode,editable,gm,say,verify,refresh,
    browse:(type,book,level)=>openLibrarySearch(type==="spell" && !a.isToken?a:undefined,{type,book,level,target:a}),
    async roll(name,bonus,detail) {
      verify();
      if (!editable || !Number.isFinite(bonus)) throw new LabError("Blocked");
      const die=await new foundry.dice.Roll("1d20").evaluate({allowInteractive:true});
      verify();
      const line=`${a.name} · ${name} · ${die.total} ${signed(bonus)} = ${die.total+bonus}`;
      if (!await foundry.documents.ChatMessage.create({whisper:[viewer.id],flags:{[scope]:{skillReport:true}},
        content:`<p>${esc(line)}</p>${detail?`<small>${esc(detail)}</small>`:""}`})) throw new LabError("Uncertain");
    }};
}

function person(ctx:SheetContext,sheet:Source):Model {
  const {actor:a,hero:d,editable,mode}=ctx,s=a.system,build=s.build;
  const gm=ctx.gm && !a.isToken;
  const view=profileView(a),p=view.profile,actions=profileActions(sheet);
  const profile=editable && canEditProfile(a)?{text:say("编辑档案","Edit profile"),run:actions.open}:undefined;
  const body=stature(a),size=text(say(labels[body.current.index],body.current.name));
  const xp=s.experience,track=game.settings.get(scope,"xpMode"),next=d && threshold(track,d.level);
  const controls=ctx.gm && a.isToken && a.type==="npc"?tokenHealthControl(a,ctx.verify):healthControl(a);
  const canEdit=editable && controls.editableTier!=="gm" && (!ctx.viewer.isGM || ctx.gm);
  function health(key:"hp"|"temp"|"nonlethal",value:number):Cell {
    return {text:String(value),detail:canEdit?say("输入数值或 +5 / -3；滚轮步进，回车提交。","Enter a value or +5 / -3. Wheel to step, Enter to apply."):undefined,
      ...canEdit && {input:"number",min:key==="hp"?-1000000:0,run:async v=>{
        await controls.submit(key,v??"");
        if (a.isToken) ctx.refresh();
      }}};
  }
  const w=wounds(a),levels=say("健康 轻伤 受伤 重伤","Healthy Grazed Wounded Critical").split(" ");
  const badges=defenseBadges(a),stats=ctx.breakdowns!,effects=ctx.effects;
  function detail(key:Stat) {
    const b=stats.get(key);
    return b?[...b.rows.map(r=>`${r.name} ${signed(r.value)}`),...b.notes].join("\n"):"";
  }
  const notes=p.defenseNotes;
  const defenses:Cells={flatCmd:{...text(s.defenses.flatManeuver),detail:`CMD ${s.defenses.maneuver??"—"} → ${s.defenses.flatManeuver??"—"}`},
    sr:{...text(s.battle.sr),detail:notes?.sr||say("法术抗力","Spell resistance")}};
  for (const k of ["ac","touch","flat","cmd","fort","ref","will"] as const) {
    const base=stats.get(k)?.total??null;
    const save=k==="fort" || k==="ref" || k==="will";
    const n=save && effects?effects.save(k):base;
    const hint=[detail(k),n!==null && base!==null && n!==base?`${say("临时修正","Effects")} ${signed(n-base)}`:"",
      save?say("直投不含一次性加值","Test rolls exclude one-use bonuses"):"",
      save?notes?.saves:k==="cmd"?notes?.cmd:notes?.ac].filter(Boolean).join("\n");
    defenses[k]={...text(save && n!==null?signed(n):n),detail:hint,run:save && n!==null && editable?()=>ctx.roll(label(k),n,hint):undefined};
  }
  const rows=abilities.map(k=>{
    const b=stats.get(k),mod=b?.modifier,info=detail(k);
    return {id:k,cells:{ability:text(label(k)),base:text(build?.scores[k]??s.npcScores?.[k]??b?.base),
      score:{...text(b?.total),detail:info},mod:text(mod==null?null:signed(mod)),
      damage:text(s.abilityDamage[k]),drain:text(s.abilityDrain[k]),penalty:text(-damagePenalty(s,k)),
      roll:mod==null || !editable || mode!=="free"?undefined:{text:"d20",run:()=>explore(a,{kind:"check",key:k})}}};
  });
  const asf=armorFailure(ctx),depth=gm?{text:say("生存与伤势","Survival & injury"),run:()=>openDepth(a)}:undefined;
  const languages=text(view.languagesText),senses=text(view.sensesText),budget=view.budget;
  const defense=(...keys:string[])=>text(badges.filter(b=>keys.includes(b.key)).map(b=>`${b.name} ${b.value}`).join(" · "));
  const story=(key:"biography"|"notes"):Cell=>({text:view[key],input:"notes",disabled:!profile || !view.valid,
    run:profile && view.valid?value=>actions.saveText(key,value??""):undefined});
  const move=(feet:number|null)=>text(feet==null?null:`${feet} ft`);
  const dice=build?.steps.reduce((sum,r)=>sum+r.die,0),fcb=build?.steps.filter(r=>r.fcb==="hp").length??0;
  const hpDetail=dice==null?say("录入或模板生命值","Entered or template HP"):
    `HD ${dice} · FCB +${fcb} · ${say("体质及其他修正","Constitution and other modifiers")} ${signed(s.hp.max-dice-fcb)} = ${s.hp.max}`;
  return {
    "header-identity":{fields:{portrait:{text:a.name,image:a.img},name:text(a.name),level:text(d?.level??manualHD(s)??say("待核定","Unverified")),
      classes:text(d?jobs.filter(k=>d.levels[k]).map(k=>`${label(k)} ${d.levels[k]}`).join(" / "):s.creature?.creatureType),
      race:text(build?label(build.race):s.creature?.traits?.join(", ")),size,
      alignment:text(p.alignment?profileLabel(alignments[p.alignment]):null),faith:text(p.faith),gender:text(p.gender),
      age:text(p.age),height:text(p.height),weight:text(p.weight),profile,
      experience:a.type==="character"?{text:track==="milestone"?say("里程碑","Milestone"):`${xp} / ${next??"—"}`,
        progress:next?{value:xp,max:next}:undefined}:undefined,
      advance:editable && d && canUpgrade(a)?{text:say("升级","Level up"),run:()=>wizard(a)}:undefined}},
    "vitals-hp":{fields:{hpCurrent:{...health("hp",s.hp.value),progress:{value:s.hp.value,max:s.hp.max}},
      hpMax:{...text(s.hp.max),detail:hpDetail},hpTemp:health("temp",s.hp.temp),nonlethal:health("nonlethal",s.nonlethal),
      life:text(badges.find(b=>b.key==="health")?.value),
      permission:text(!canEdit?say("只读","Read only"):controls.editableTier==="direct"?say("直接修改","Direct"):say("提交 GM","GM review")),
      woundBadge:{text:`${levels[w.level]} · ${w.multiplier?`−${w.penalty}`:say("仅提示","Off")}${s.woundOverride>=0?" *":""}`,
        detail:levels.map((name,i)=>`${name} ${[">75%","≤75%","≤50%","≤25%"][i]}`).join(" · "),tone:w.level>=2?"danger":"success"},
      adjust:gm?{text:say("覆写伤势","Override"),run:()=>adjustWounds(a)}:undefined,
      rest:editable && !a.isToken && mode==="free" && a.type==="character" && !s.bond && !s.masterLink && s.venue==="none"?
        gm?{text:say("休息","Rest"),run:()=>d?rest(a):restManual(a)}:
          !ctx.viewer.isGM?{text:say("扎营 / 长休","Camp / Long rest"),run:()=>openCamp(a)}:undefined:undefined,
      undo:gm?{text:say("撤回上笔","Undo last"),run:()=>undoVital(a)}:undefined}},
    "defenses-table":{fields:defenses},
    "speeds-senses":{fields:{...Object.fromEntries((["land","climb","swim","burrow","fly"] as const).map(k=>[k,move(view.speeds[k])])),
      maneuverability:text(profileLabel(maneuverability[p.speeds.maneuverability])),senses,languages}},
    "abilities-grid":{groups:[{id:"scores",title:say("属性检定","Ability checks"),rows,open:true}]},
    attributes:{fields:{size,acp:text(d?-d.enc.penalty:null),dexCap:text(d?Number.isFinite(d.enc.cap)?d.enc.cap:"∞":null),
      asf:text(asf==null?null:`${asf}%`),shape:text((s.activePolymorph?.mechanics?.shape??s.stature?.shape)==="long"?say("长身","Long"):say("直立","Tall")),
      space:move(body.current.space),reach:move(linkedReach(a,s.battle.reach,body)),age:text(p.ageCategory?profileLabel(ages[p.ageCategory]):null),
      quadruped:text(s.masterLink?.kind==="mount" || s.masterLink?.kind==="companion" || s.bond || p.quadruped?say("是","Yes"):
        p.quadruped===false?say("否","No"):null),negative:text(s.negativeLevels.temp+s.negativeLevels.permanent+drainedLevels(a)),depth}},
    proficiencies:{fields:{weapons:text(view.weaponsText),armor:text(view.armorText),languages,senses,profile,
      budget:{text:`${budget.used} / ${budget.total}${budget.manual?say(" · 手裁"," · Manual"):""}`,
        detail:`${budget.initial} + ${budget.free.length} + INT ${budget.intelligence} + ${say("语言学","Linguistics")} ${budget.linguistics}`,tone:budget.remaining<0?"danger":undefined}}},
    "defense-details":{fields:{dr:defense("dr"),resistance:defense("resistance"),immunity:defense("immunity","critical","precision"),
      vulnerability:defense("vulnerability"),other:defense("review","bleed","nonlethal","negative-levels"),sr:defenses.sr,
      guard:gm?{text:say("防御阵列","Defense array"),run:()=>openGuard(a)}:undefined,editNotes:profile,
      notes:text(notes && Object.entries(notes).filter(([,v])=>v).map(([k,v])=>`${k==="saves"?say("豁免","Saves"):k.toUpperCase()}: ${v}`).join(" · "))}},
    "quick-actions":{fields:{search:{text:say("全局检索","Search"),run:()=>openLibrarySearch()},
      spells:{text:say("浏览法术","Browse spells"),run:()=>ctx.browse("spell")},
      party:game.settings.get(scope,"quartermaster")?{text:say("团队经济管理面板","Party Economy Manager"),run:()=>openParty()}:undefined,profile,depth,
      market:editable && !a.isToken && a.type==="character" && s.venue==="none"?{text:say("城镇商店","Town shop"),run:()=>visit(a)}:undefined,
      craft:gm && !s.bond && s.venue==="none" && game.settings.get(scope,"crafting")?{text:say("造物工坊","Workshop"),run:()=>design(a)}:undefined,
      override:d && gm?{text:say("覆写","Override"),run:()=>overrideStats(a)}:undefined,
      revert:gm && build?.steps.at(-1)?.undo?{text:say("撤回升级","Undo level"),run:()=>revert(a)}:undefined,
      mode:text(mode==="free"?say("自由探索","Exploration"):mode==="turn"?say("当前回合","Your turn"):say("等待回合","Waiting"))}},
    "skills-table":skillsWidget(ctx,effects),"features-grouped":featuresWidget(ctx),
    biography:{fields:{text:story("biography")}},notes:{fields:{text:story("notes"),
      magic:text(ctx.items.filter(i=>{
        if (i.type!=="gear" || sealedLocaleItem(i)) return false;
        const key=i.system.contentId??"",entry=catalogById.get(key);
        return i.system.kind==="magic" || i.system.product || (entry?.type==="gear"?entry.subtype:extension(key)?.subtype)==="magic";
      })
        .map(i=>itemView(i).name).join(" · "))}}
  };
}

// Wrap every capability, including nested rows and group tools. A cached model
// cannot be used after a permission change, session change or sheet redraw.
function guardCells(model:Model,verify:()=>void) {
  function protect(cells?:Cells) {
    for (const cell of Object.values(cells??{})) {
      for (const key of ["run","quick"] as const) {
        const run=cell?.[key];
        if (cell && run) cell[key]=value=>{verify();if (cell.disabled) throw new LabError("Blocked");return run(value);};
      }
    }
  }
  const rows=(list:SheetRow[])=>{for (const r of list) {protect(r.cells);if (r.children) rows(r.children);}};
  for (const w of Object.values(model)) {
    protect(w.fields);
    for (const b of w.books??[]) protect(b.fields);
    for (const g of w.groups??[]) {protect(g.tools);rows(g.rows);}
  }
  return model;
}
export function buildActorViewModel(sheet:Source,refresh:()=>void,current:()=>boolean):Model {
  if (!hasAccess(sheet.actor)) throw new LabError("Blocked");
  const ctx=context(sheet,refresh,current),a=ctx.actor;
  if (a.type==="loot") return guardCells({"header-identity":{fields:{name:text(a.name),portrait:{text:a.name,image:a.img}}},
    ...inventoryWidgets(ctx),notes:{fields:{text:text(a.system.summary)}}},ctx.verify);
  return guardCells({...person(ctx,sheet),...combatWidgets(ctx),...inventoryWidgets(ctx),...spellWidgets(ctx)},ctx.verify);
}
