import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";
import type { Combat, Event } from "../lab/battle-state";
import type { Receipt } from "../lab/settlement";
import type { Entry } from "../economy/ledger";
import { gold, total } from "../economy/pricing";
import { scope } from "../lab/authority";
import type { Result } from "../lifecycle";
import type { Draft, Outcome } from "./model";
import { capture, forget, plain, recording } from "./service";
import { highlight } from "../depth/health";
import { snapshot } from "../depth/rules";

type Actor=foundry.documents.Actor;
const say=(zh:string,en:string)=>game.i18n.lang==="cn"?zh:en;
const name=(s?:string|null)=>plain(s??"").replace(/\s+/g," ").slice(0,120)||"—";
function publicDocument(doc:Actor|LabScene) {
  const players=[...game.users.values()].filter(u=>!u.isGM);
  if (doc.ownership ? !((doc.ownership.default??0)>=2) : !players.length) return false;
  return players.every(u=>doc.testUserPermission(u,"OBSERVER"));
}
function location(scene?:LabScene|null) {
  const place=name(scene?.navName||scene?.name);
  return {place,secret:!scene || !scene.active || !scene.navigation || !publicDocument(scene)};
}
function actorName(a?:Actor|null,token?:LabToken|null) {
  const t=token??(a && [...game.scenes.active?.tokens??[]].find(t=>t.actor===a));
  const secret=!a || !!a.system.secret || !!a.prototypeToken?.hidden || !!t?.hidden ||
    !!t && (t.actor!==a || location(t.parent).secret || game.combat?.turns.some(p=>p.token===t && p.hidden)===true);
  if (t) return {who:name(t.name),secret};
  return {who:name(a?.name),secret:secret || !a || !publicDocument(a)};
}

// Ignore rendered dice, interactive cards and hidden HTML, including their descendants.
export function speech(html:string) {
  const parts:string[]=[];
  let card=false,secret=false;
  const walk=(node:DefaultTreeAdapterTypes.Node,depth:number)=>{
    if (depth>100) {card=true;return;}
    if (node.nodeName==="#text" && "value" in node) parts.push(node.value);
    if ("tagName" in node) {
      if (["script","style","template","svg","iframe","object","noscript"].includes(node.tagName) ||
        node.attrs.some(a=>a.name==="hidden" || a.name==="style" && /display\s*:\s*none/i.test(a.value))) return;
      if (["button","form","input","details"].includes(node.tagName) ||
          node.attrs.some(a=>a.name==="class" && /(?:dice-|inline-roll|chat-card|reborn-)/i.test(a.value))) card=true;
      if (node.attrs.some(a=>
        a.name==="class" && /(?:^|\s)(?:secret|gm-only|gm-sensitive-data)(?:\s|$)/i.test(a.value) ||
        a.name==="data-visibility" && a.value.trim().toLowerCase()!=="all")) secret=true;
      if (["br","p","div","li"].includes(node.tagName)) parts.push("\n");
    }
    if ("childNodes" in node) for (const child of node.childNodes) walk(child,depth+1);
    if ("tagName" in node && ["p","div","li"].includes(node.tagName)) parts.push("\n");
  };
  walk(parseFragment(html),0);
  const text=card?"":plain(parts.join("").replace(/\n{3,}/g,"\n\n"));
  if (/\[\[\s*\/\s*(?:gmr(?:oll)?|br(?:oll)?|blindroll|sr(?:oll)?|selfroll)\b/i.test(text)) secret=true;
  return {text,secret};
}
export function chat(m:LabMessage) {
  if (!recording()) return;
  const kind=m.author?.isGM?"gm":"ic";
  capture(kind,()=>{
    const u=m.author,s=m.speaker;
    if (!u || game.users.get(u.id)!==u || !m.isContentVisible || m.isRoll || m.rolls?.length ||
        m.flags?.[scope] || !m.content || kind==="gm" && u!==game.user ||
        kind==="ic" && (!s?.actor || ![CONST.CHAT_MESSAGE_STYLES.IC,CONST.CHAT_MESSAGE_STYLES.EMOTE].includes(m.style))) return [];
    const {text,secret:privateText}=speech(m.content);
    if (!text) return [];
    const scene=s?.scene?game.scenes.get(s.scene):game.scenes.active;
    const token=s?.token?scene?.tokens.get(s.token):undefined;
    const actor=token?.actor??(s?.actor?game.actors.get(s.actor):undefined);
    const speaker=actorName(actor,token);
    const secret=privateText || m.blind || !Array.isArray(m.whisper) || m.whisper.length>0 ||
      !!(s?.scene || s?.token) && location(scene).secret ||
      !!s?.token && (!token || token.actorId!==s.actor) || !!(s?.actor || s?.token) && speaker.secret;
    return [{kind,text,secret,who:kind==="gm" && m.style!==CONST.CHAT_MESSAGE_STYLES.IC &&
      m.style!==CONST.CHAT_MESSAGE_STYLES.EMOTE?"GM":speaker.who,ref:`m:${m.id}`}];
  });
}

function result(hit?:boolean,critical?:boolean,fumble?:boolean):Outcome {
  return critical?"crit_success":hit===false?fumble?"crit_failure":"failure":"success";
}
// A narrative label, not a new rule or a field on the replicated combat receipt.
const fumbles=new WeakSet<Result>();
export function missed(r:Result) {
  if (recording()) fumbles.add(r);
}
// Private settlement cards transport the formula to the GM even for public actions.
const publicCards=new WeakSet<Event>();
export function cardMode(e:Event,mode:string) {
  if (recording() && !e.private && mode==="public") publicCards.add(e);
}
export function conceal(e:Event) {
  publicCards.delete(e);
}
export function battle(c:Combat,e:Event) {
  if (!recording()) return;
  for (const kind of ["battle","loot"] as const) capture(kind,()=>{
    const source=c.turns.find(p=>p.id===e.source);
    const from=actorName(source?.actor,source?.token),scene=location(c.scene);
    const ref=`b:${e.id}`,fight=c.id,place=scene.place;
    const secret=scene.secret || from.secret || !source?.token || !!source.hidden || !!e.request ||
      game.settings.get("core","messageMode")!=="public" || !!e.private && !publicCards.has(e);
    const rows:Draft[]=[];
    const label=e.technique?say("特技","Ability"):e.magic?.item?say("使用消耗品","Use item"):
      game.i18n.localize(`Reborn.Battle.${e.kind}`);
    const affected=e.kind==="status" && e.effect?[e.effect.subject]:e.targets;
    for (const id of new Set([...affected,...e.changes.map(d=>d.id)])) {
      const p=c.turns.find(t=>t.id===id),to=actorName(p?.actor,p?.token);
      const base={ref,fight,place,who:from.who,target:to.who,secret:secret || to.secret || !p?.token || !!p.hidden};
      const change=e.changes.find(d=>d.id===id);
      if (kind==="battle" && change && p?.actor?.system.survival) {
        const after=change.care?.after??snapshot(p.actor);
        const text=highlight(p.actor,change.care?.before??{...after,hp:after.hp-change.hp},after);
        if (change.care && change.care.before.survival.lastBleed!==after.survival.lastBleed)
          rows.push({...base,kind,text:say("流血","Bleeding"),who:to.who,target:undefined});
        if (change.care && change.care.before.survival.lastCheck!==after.survival.lastCheck && !after.survival.stable)
          rows.push({...base,kind,text:say("稳定检定失败","Failed to stabilize"),who:to.who,target:undefined});
        if (text) rows.push({...base,kind,text,who:to.who,target:undefined});
      }
      if (kind==="loot") {
        const hp=p?.actor?.system.hp.value;
        if (hp!==undefined && hp<=0 && change && hp-change.hp>0)
          rows.push({...base,kind,text:say("击倒","Defeated")});
        continue;
      }
      if (e.kind==="status" || e.kind==="clear") {
        if (e.kind==="status" && e.effect?.subject===id) {
          const condition=game.i18n.localize(`Reborn.Battle.${e.effect.kind}`);
          rows.push({...base,kind,text:`${label} · ${condition}`,outcome:"success"});
        } else if (e.kind==="clear" && id===e.targets[0] && (e.removed?.length || e.cancel?.length)) {
          rows.push({...base,kind,text:label,outcome:"success"});
        }
        continue;
      }
      const r=e.results?.[id];
      if (!r || !Object.keys(r).length) continue;
      rows.push({...base,kind,text:label,outcome:result(r.resisted?false:r.hit,r.critical,fumbles.has(r))});
      if (r.saved!==undefined) rows.push({...base,kind,who:to.who,target:from.who,
        text:say("豁免","Save"),outcome:result(r.saved)});
    }
    if (kind==="battle" && !rows.length && !e.results && (e.kind==="cast" || e.kind==="heal" || e.technique))
      rows.push({kind,ref,fight,place,secret,who:from.who,
        text:e.concentrationLost?say("专注失败 · 法术流失","Concentration failed · spell lost"):label,
        outcome:e.concentrationLost?"failure":"success"});
    return rows;
  });
}
export function quick(token:LabToken,r:Receipt,origin?:LabToken|null) {
  const ref=`q:${r.id}`;
  if (r.status==="undone") return forget(ref);
  if (!recording()) return;
  for (const kind of ["battle","loot"] as const) capture(kind,()=>{
    const common={ref,kind,secret:true,who:name(origin?.name),target:name(token.name),fight:game.combat?.id};
    if (kind==="battle") return r.attack?[{...common,text:say("攻击","Strike"),
      outcome:result(r.attack.hit,r.attack.confirmation?.hit,r.attack.die===1)}]:[];
    const hp=token.actor?.system.hp.value;
    return hp!==undefined && hp<=0 && hp+r.loss-(r.absorbed??0)>0?[{...common,text:say("击倒","Defeated")}]:[];
  });
}
export function sceneChange(scene:LabScene,changes:{active?:boolean}) {
  if (changes.active===true) capture("travel",()=>{
    const {place,secret}=location(scene);
    return [{kind:"travel",text:say(`进入${place}`,`Entered ${place}`),secret}];
  });
}
export function travel(scene?:LabScene,token?:LabToken,ref?:string) {
  capture("travel",()=>{
    const {place,secret}=location(scene);
    if (!token) return [{kind:"travel",text:say(`${place}：遭遇已生成`,`${place}: encounter prepared`),secret:true}];
    const who=actorName(token.actor,token);
    const level=name(scene?.levels.get(token.level)?.name);
    return [{kind:"travel",ref,text:say(`${who.who} 转场至 ${place} · ${level}`,`${who.who} moved to ${place} · ${level}`),
      secret:secret || who.secret}];
  });
}
export function elapsed(seconds:number) {
  if (!seconds) return;
  capture("time",()=>{
    const unit=seconds%86400===0?86400:seconds%3600===0?3600:seconds%60===0?60:1;
    const label=unit===86400?say("天","d"):unit===3600?say("小时","h"):unit===60?say("分钟","min"):say("秒","s");
    return [{kind:"time",text:`${say("世界时间","World time")} ${seconds>0?"+":""}${seconds/unit} ${label}`,secret:false}];
  });
}
export function rested(a:Actor) {
  capture("time",()=>{
    const {who,secret}=actorName(a);
    return [{kind:"time",text:say(`${who} 完成休息`,`${who} rested`),secret}];
  });
}

export type Deal={shop:string;buyer:string;action:"buy"|"sell"}|"split";
export function economy(e:Entry,deal?:Deal) {
  if (e.phase==="undone") return forget(`e:${e.id}`);
  if (e.purpose==="hazard") return;
  if (!recording() || e.phase!=="done") return;
  const ref=`e:${e.id}`;
  if (e.purpose==="xp") {
    capture("battle",()=>[{kind:"battle",ref,text:e.summary,secret:true}]);
    return;
  }
  if (e.purpose==="camp") {
    capture("time",()=>[{kind:"time",ref,text:say("全队扎营 8 小时","Party camped for 8 hours"),secret:true}]);
    return;
  }
  if (e.purpose==="depth") {
    capture("battle",()=>e.steps.flatMap(s=>{
      if (s.kind!=="care") return [];
      const a=game.actors.get(s.actor);
      if (!a) return [];
      const text=highlight(a,s.before.vitals,s.after.vitals);
      return text?[{kind:"battle" as const,ref,text,who:actorName(a).who,secret:true}]:[];
    }));
    return;
  }
  if (e.reveal) {
    capture("loot",()=>[{kind:"loot",ref,text:say("一件物品已鉴定","An item was identified"),
      secret:actorName(game.actors.get(e.steps[0]?.actor)).secret}]);
    return;
  }
  if (e.job?.state==="complete") {
    const job=e.job;
    capture("craft",()=>{
      const {who,secret}=actorName(game.actors.get(job.actor));
      return [{kind:"craft",ref,secret,text:`${who} ${job.original?say("升级","upgraded"):say("制成","crafted")} ${name(job.name)}`}];
    });
    return;
  }
  if (deal && deal!=="split") {
    capture("trade",()=>{
      const actor=actorName(game.actors.get(deal.buyer)),shop=actorName(game.actors.get(deal.shop));
      const cash=e.steps.find(s=>s.actor===deal.buyer && s.kind==="wallet");
      const goods=e.steps.find(s=>s.actor===deal.buyer && s.kind==="item");
      if (cash?.kind!=="wallet" || goods?.kind!=="item") return [];
      const price=gold(Math.abs(total(cash.after)-total(cash.before)));
      const n=Math.abs(Number(goods.after?.system.quantity??0)-Number(goods.before?.system.quantity??0));
      const item=`${name(goods.after?.name??goods.before?.name)} ×${n}`;
      const action=deal.action==="buy"?say(`消费 ${price} 购入 ${item}`,`bought ${item} for ${price}`):
        say(`出售 ${item} 获得 ${price}`,`sold ${item} for ${price}`);
      return [{kind:"trade",ref,secret:actor.secret || shop.secret,text:`${actor.who} · ${shop.who} · ${action}`}];
    });
    return;
  }
  if (deal==="split") capture("loot",()=>{
    const chest=e.steps.map(s=>game.actors.get(s.actor)).find(a=>a?.system.venue==="loot");
    if (!chest) return [];
    const items:string[]=[];
    let cp=0,secret=actorName(chest).secret;
    for (const s of e.steps) {
      if (s.actor!==chest.id) {secret ||= actorName(game.actors.get(s.actor)).secret;continue;}
      if (s.kind==="wallet") cp+=total(s.before)-total(s.after);
      if (s.kind==="item" && s.before) items.push(`${s.before.system.identified===false?say("未鉴定物品","Unidentified item"):name(s.before.name)} ×${Number(s.before.system.quantity)-Number(s.after?.system.quantity??0)}`);
    }
    return [{kind:"loot",secret,ref,fight:game.combat?.id,text:[say("小队分赃","Party loot"),gold(cp),...items].join(" · ")}];
  });
}
