import { z } from "zod";
import { cn, type Actor } from "../character/actor";
import { account, assertNative, commit, ensureSettled, equal, jobs, ledger, savePackDrops, walletStep, type Draft, type Step } from "../economy/ledger";
import { basic, cashAmount, cp, gold, total, wallet } from "../economy/pricing";
import { pay, tradable, transfer } from "../economy/trade";
import { schedule } from "../economy/crafting";
import { quantity, sku } from "../economy/shop/config";
import { teamListings, teamQuote } from "../economy/shop/team";
import { currentRequest, requireDirector, scope, writer, writerEpoch } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { activeTurn, canSpend, requireTurn, saveTurn, turnWrite } from "../lab/turn";
import { spend } from "../rules/turn";
import { disclosed } from "../library";
import { confirm, esc } from "../spells/display";
import { appearance } from "../qol/appearance";
import { loadMode, payCoins } from "./load";
import { assignment, canRecover, carrier, chest, currentPlace, dropped, enabled, id, packing, pc, projectJob, roster, rosterSchema,
  readableLoad, shares, validateRoster, vaultFor, weights, type Roster } from "./state";

export const say=(zh:string,en:string)=>cn()?zh:en;
const lot=z.strictObject({actor:id,item:id,quantity});
const action=z.discriminatedUnion("kind",[
  z.strictObject({kind:z.literal("sweep"),box:id}),
  z.strictObject({kind:z.literal("move"),lines:z.array(lot.extend({to:id})).min(1).max(200)}),
  z.strictObject({kind:z.literal("sell"),shop:id,split:z.boolean(),lines:z.array(lot).min(1).max(200)}),
  z.strictObject({kind:z.literal("buy"),shop:id,lines:z.array(z.strictObject({actor:id,key:sku,quantity})).min(1).max(100)}),
  z.strictObject({kind:z.literal("craft"),maker:id,to:id,name:z.string().trim().min(1).max(80).regex(/^[^<>\p{C}@[\]]+$/u),price:cp,cl:z.int().min(1).max(20)}),
  z.strictObject({kind:z.literal("exchange"),actor:id,coins:wallet}),
  z.strictObject({kind:z.literal("assign"),places:assignment}),
  z.strictObject({kind:z.literal("pack"),actor:id,drop:z.boolean()}),
  z.strictObject({kind:z.literal("recover"),actor:id}),
  z.strictObject({kind:z.literal("cash"),amount:cashAmount,to:id.or(z.literal("all"))})
]);
export type Action=z.infer<typeof action>;
const ticket=z.strictObject({op:action,version:z.int().nonnegative(),ref:z.string().regex(/^[0-9a-f]{64}$/)});
type Ticket=z.infer<typeof ticket>;
const reject=()=>new LabError("Blocked");
const conflict=()=>new LabError("Conflict");

export async function configure(previous:Roster,next:Roster) {
  const value=rosterSchema.parse({...next,version:previous.version+1});
  await turnWrite(async()=>{
    requireDirector();
    await ensureSettled();
    validateRoster(value);
    if (!equal(previous,roster())) throw conflict();
    const old=previous.vault && game.actors.get(previous.vault);
    if (old && Object.keys(dropped(old).actors).length && (previous.vault!==value.vault ||
        Object.keys(dropped(old).actors).some(k=>!carrier(game.actors.get(k),value)))) throw reject();
    await game.settings.set(scope,"partyRoster",value);
    if (!equal(value,roster())) throw new LabError("Uncertain");
  });
}

export function memberIds(user:LabUser,r:Roster) {
  return r.members.filter(k=>{
    const a=game.actors.get(k);
    return pc(a) && a.testUserPermission(user,"OWNER") && disclosed(a,user);
  });
}
export function supervisor(user:LabUser,r:Roster) {
  return user.isGM?user===game.user && writer()===user:user.active && memberIds(user,r).some(k=>r.stewards.includes(k));
}
function visible(a:Actor,u:LabUser) {
  if (!a.visible || !a.testUserPermission(u,"OBSERVER") || !u.isGM && !disclosed(a,u)) throw reject();
  return a;
}
function authorize(op:Action,u:LabUser,version:number) {
  if (!enabled() || game.users.get(u.id)!==u) throw reject();
  assertNative("trade");
  const r=roster();
  if (r.version!==version) throw conflict();
  const vault=visible(vaultFor(r),u);
  if (u.isGM) requireDirector();
  if (op.kind==="recover") {
    if (!u.isGM) throw reject();
  } else if (op.kind==="pack") {
    const owner=visible(account(op.actor),u);
    if (!carrier(owner,r) || !u.isGM && (!memberIds(u,r).length || !owner.testUserPermission(u,"OWNER"))) throw reject();
  } else if (!supervisor(u,r) && !(op.kind==="assign" && memberIds(u,r).length)) throw reject();
  if (op.kind==="craft" && !game.settings.get(scope,"crafting")) throw reject();
  return {r,vault};
}
function item(a:Actor,k:string,user:LabUser) {
  const i=a.items.get(k);
  if (!i || i.parent!==a || i.type!=="gear" || !i.visible || !i.testUserPermission(user,"OBSERVER") ||
      i.system.reserved || i.system.equipped || !i.system.quantity) throw reject();
  return i;
}
export function publicLabel(i:foundry.documents.Item) {
  return i.system.identified===false || i.system.seal?appearance(i.system):i.name;
}
function sceneKey() {return game.scenes.active?.id??"camp";}
function packTurn(a:Actor) {
  if (loadMode()!=="strict" || ![...game.combats].some(c=>c.started)) return;
  const turn=activeTurn();
  if (!turn || turn.actor!==a || !canSpend(turn,"move")) throw new LabError("StaleTurn");
  return turn;
}
function plan(op:Action,user:LabUser,version:number,nonce:string) {
  try {return buildPlan(op,user,version,nonce);}
  catch (error) {
    if (error instanceof z.ZodError && error.issues.every(i=>i.code==="too_big" || i.code==="too_small"))
      throw new LabError("InvalidNumber");
    if (error instanceof RangeError && ["funds","wallet capacity"].includes(error.message)) throw reject();
    throw error;
  }
}
function buildPlan(op:Action,user:LabUser,version:number,nonce:string) {
  const {r,vault}=authorize(op,user,version);
  const holder=(key:string)=>{
    if (key===vault.id) return vault;
    const a=visible(account(key),user);
    if (!pc(a) || !r.members.includes(key)) throw reject();
    return a;
  };
  const pack=packing(vault),old=pack.revision;
  const steps:Step[]=[],notes:string[]=[];
  let quote="",job:Draft["job"],deal:Draft["deal"];
  const fromBox=(key:string)=>{
    const box=visible(account(key),user);
    if (!chest(box) || key===vault.id) throw reject();
    return box;
  };
  const move=(source:Actor,to:Actor,key:string,n:number)=>{
    const i=item(source,key,user);
    if (n>i.system.quantity) throw reject();
    const draft=transfer(source,to,key,n,0);
    steps.push(...draft.steps);
    notes.push(`${source.name} → ${to.name} · ${publicLabel(i)} × ${n}`);
    const target=draft.steps.at(-1);
    if (target?.kind==="item" && to===vault) pack.origins[target.id]=nonce;
  };
  if (op.kind==="sweep") {
    const box=fromBox(op.box),money=total(box.system.wallet);
    if (money) {
      const d=pay(box,vault,money);
      steps.push(...d.steps);notes.push(d.summary);
    }
    for (const i of box.items) {
      if (i.type!=="gear" || i.system.equipped || i.system.reserved || !i.system.quantity ||
          !i.visible || !i.testUserPermission(user,"OBSERVER") || i.system.identified!==false && !tradable(i)) continue;
      move(box,vault,i.id,i.system.quantity);
    }
    deal="split";
  } else if (op.kind==="move") {
    for (const row of op.lines) {
      const source=chest(game.actors.get(row.actor)) && row.actor!==vault.id?fromBox(row.actor):holder(row.actor);
      move(source,holder(row.to),row.item,row.quantity);
    }
    if (op.lines.some(l=>chest(game.actors.get(l.actor)))) deal="split";
  } else if (op.kind==="sell" || op.kind==="buy") {
    for (const line of op.lines) {
      const owner=holder(line.actor);
      if ("item" in line) {
        const i=item(owner,line.item,user);
        if (i.system.identified===false || i.system.seal) throw reject();
      }
    }
    const q=teamQuote(op.shop,op.kind==="sell"?op.lines:[],op.kind==="buy"?op.lines:[],user);
    if (q.cost>total(vault.system.wallet)) throw reject();
    steps.push(...q.steps);notes.push(q.summary);quote=q.revision;
    if (op.kind==="sell" && op.split) {
      if (!r.members.length) throw reject();
      const amount=Math.floor(q.income/r.members.length);
      if (amount) for (const k of r.members) steps.push(walletStep(holder(k),amount));
      const left=q.income%r.members.length;
      if (left) steps.push(walletStep(vault,left));
      notes.push(`${say("每人","Each")} ${gold(amount)} · ${vault.name} +${gold(left)}`);
    } else {
      steps.push(walletStep(vault,q.income-q.cost));
      notes.push(`${vault.name} · ${gold(q.income-q.cost)}`);
    }
  } else if (op.kind==="cash") {
    const targets=op.to==="all"?r.members.map(holder):[holder(op.to)];
    if (!targets.length || targets.includes(vault) || op.amount<targets.length || op.amount>total(vault.system.wallet)) throw reject();
    const amount=Math.floor(op.amount/targets.length);
    let cash={...vault.system.wallet};
    for (const a of targets) {
      const [left,after]=payCoins(cash,a.system.wallet,amount);
      steps.push({kind:"wallet",actor:a.id,before:{...a.system.wallet},after});
      cash=left;
      notes.push(`${vault.name} → ${a.name} · ${gold(amount)}`);
    }
    steps.unshift({kind:"wallet",actor:vault.id,before:{...vault.system.wallet},after:cash});
  } else if (op.kind==="craft") {
    const a=holder(op.maker),target=holder(op.to);
    if (a===vault || target===vault) throw reject();
    if (!op.price || op.price%2) throw new LabError("InvalidNumber");
    if (op.price/2>total(vault.system.wallet)) throw reject();
    const draft=schedule(a,{name:op.name,recipe:{...basic,kind:"custom",slot:"none",custom:op.price,enhancement:0,cl:op.cl},
      start:Math.floor(game.time.worldTime/86400),reason:say("GM 核准团队定制","GM approved team commission"),
      masterwork:false,eligibleTarget:false},nonce,{vault,recipient:target});
    job=draft.job!;
    projectJob(pack,job);
    steps.push(...draft.steps);
    notes.push(`${a.name} → ${target.name} · ${op.name} · ${vault.name} −${gold(job.quote.cost)} · ${say("节省","Save")} ${gold(op.price-job.quote.cost)} · ${job.quote.hours} h · DC ${job.quote.dc} · ${job.quote.exceptions.join(", ")}`);
  } else if (op.kind==="exchange") {
    const a=holder(op.actor),before={...a.system.wallet};
    if (total(before)!==total(op.coins) || equal(before,op.coins)) throw reject();
    steps.push({kind:"wallet",actor:a.id,before,after:op.coins});
    notes.push(`${a.name} · ${JSON.stringify(before)} → ${JSON.stringify(op.coins)}`);
  } else if (op.kind==="assign") {
    const available=weights(vault,user),down=dropped(vault);
    if (loadMode()==="off") throw reject();
    quote=digest([down,Object.keys(op.places).map(k=>[k,pack.places[k],available.get(k)])]);
    for (const [key,to] of Object.entries(op.places)) {
      if (!available.has(key)) throw conflict();
      if (to && to!=="base" && to!=="bag") {
        const recipient=visible(account(to),user);
        if (!carrier(recipient,r) || !readableLoad(vault,recipient,key)) throw reject();
      }
      const prev=currentPlace(pack.places[key],r,down.actors);
      if (prev && prev!=="base" && prev!=="bag" && carrier(game.actors.get(prev),r)) visible(account(prev),user);
      if ((prev??null)===to) continue;
      if (prev && down.actors[prev] || to && down.actors[to]) throw reject();
      if (!supervisor(user,r) && [prev,to].some(v=>v && (v==="base" || v==="bag" || !account(v).testUserPermission(user,"OWNER")))) throw reject();
      notes.push(`${key==="coins"?say("硬币","Coins"):publicLabel(item(vault,key,user))} → ${to==="bag"?say("次元袋","Bag"):to==="base"?say("基地","Base"):to?account(to).name:"—"}`);
      if (to) pack.places[key]=to;
      else delete pack.places[key];
    }
    // Only the writer sees the full roster. Never interpret a player's missing document as a vacant assignment.
    if (game.user.isGM) for (const [key,dest] of Object.entries(pack.places))
      if (dest!=="base" && dest!=="bag" && !down.actors[dest] && !carrier(game.actors.get(dest),r)) delete pack.places[key];
  } else if (op.kind==="recover") {
    const before=vault.getFlag(scope,"packDrops");
    if (typeof before!=="string" || !canRecover(vault,r,op.actor)) throw reject();
    const d=dropped(vault);
    quote=digest([d,pack.places]);
    delete d.actors[op.actor];
    d.revision=nonce;
    for (const [k,dest] of Object.entries(pack.places)) if (dest===op.actor) delete pack.places[k];
    steps.push({kind:"packDrops",actor:vault.id,before,after:JSON.stringify(d)});
    notes.push(`${say("GM 收回遗留行囊并解除分摊","GM reclaim pack and release its assignments")} · ${op.actor}`);
  } else {
    const actor=account(op.actor),d=dropped(vault),turn=packTurn(actor);
    if (loadMode()==="off" || !!d.actors[actor.id]===op.drop || op.drop && !shares(vault,r,pack.places,user).loads.get(actor.id)) throw reject();
    quote=digest([d,turn?.stamp,sceneKey()]);
    notes.push(`${actor.name} · ${op.drop?say("卸包","Drop"):say("拾回","Pick up")}${turn?" · Move":""}`);
  }
  if (!notes.length) throw reject();
  // Generated item and job IDs differ between preview and approval. Bind only their source facts.
  const ref=digest([r,old,loadMode(),op,quote,job?.quote,job?.start,
    steps.map(s=>s.kind==="packDrops"?[s.actor,s.before]:s.kind==="item"?(s.before?[s.actor,s.id,s.before,s.after]:[s.actor]):s),
    op.kind==="pack"?[...weights(vault,user)]:null]);
  if (op.kind!=="pack") {
    pack.revision=nonce;
    const before=vault.getFlag(scope,"packing")??null;
    if (before!==null && typeof before!=="string") throw conflict();
    steps.push({kind:"packing",actor:vault.id,before,after:JSON.stringify(pack)});
  }
  const batch=op.kind==="sweep" || op.kind==="move" && op.lines.some(l=>l.to===vault.id);
  return {ref,steps,job,deal,summary:notes.join("\n"),batch};
}

export async function propose(value:Action) {
  const parsed=action.safeParse(value);
  if (!parsed.success) throw new LabError("InvalidNumber");
  const op=parsed.data,user=game.user,gm=writer(),epoch=writerEpoch(),version=roster().version;
  if (op.kind==="buy") await teamListings(op.shop,user);
  const {ref,summary}=plan(op,user,version,foundry.utils.randomID());
  const order={op,ref,version};
  if (!await confirm(say("核准团队操作","Review team order"),summary)) return;
  if (game.user!==user || writer()!==gm || epoch!==writerEpoch() || plan(op,user,version,foundry.utils.randomID()).ref!==ref) throw conflict();
  if (user.isGM) {
    await execute(order,user,epoch);
    return true;
  }
  const message=await foundry.documents.ChatMessage.create({whisper:[gm.id,user.id],
    content:`<p>${esc(say("团队申请","Team request"))} · ${esc(summary)}</p>`,flags:{[scope]:{quarterOrder:order,writerEpoch:epoch}}});
  if (!message) throw new LabError("Uncertain");
  ui.notifications.info(`${say("已申请","Requested")} #${message.id.slice(-6)}`);
}
function authenticate(m:LabMessage) {
  requireDirector();currentRequest(m);
  const user=m.author;
  if (!user || user.isGM || !user.active || game.users.get(user.id)!==user || m.blind || !m.isContentVisible ||
    game.messages.get(m.id)!==m || m.whisper.length!==2 || !m.whisper.includes(game.user.id) || !m.whisper.includes(user.id)) throw reject();
  return {user,order:ticket.parse(m.getFlag(scope,"quarterOrder"))};
}
export async function approve(m:LabMessage) {
  const {order,user}=authenticate(m),epoch=writerEpoch();
  if ((await ledger()).some(e=>e.request===m.id)) throw new LabError("Duplicate");
  if (order.op.kind==="buy") await teamListings(order.op.shop,user);
  const current=plan(order.op,user,order.version,foundry.utils.randomID());
  if (current.ref!==order.ref) throw conflict();
  if (await confirm(`${say("审批团队操作","Approve team order")} · ${user.name} #${m.id.slice(-6)}`,current.summary))
    await execute(order,user,epoch,m);
}
async function execute(order:Ticket,user:LabUser,epoch:string,m?:LabMessage) {
  const {op,version,ref}=order;
  const check=()=>{
    requireDirector();
    if (epoch!==writerEpoch()) throw conflict();
    if (m) {
      const live=authenticate(m);
      if (live.user!==user || !equal(live.order,order)) throw conflict();
    }
    return authorize(op,user,version);
  };
  const build=()=>{
    check();
    const nonce=foundry.utils.randomID();
    const {ref:live,batch,...draft}=plan(op,user,version,nonce);
    if (live!==ref) throw conflict();
    if (batch) draft.summary=`#${nonce.slice(-6)} · ${draft.summary}`;
    return draft;
  };
  if (op.kind==="pack") {
    await turnWrite(async()=>{
      await ensureSettled();
      build();
      const {vault}=check(),d=dropped(vault),turn=packTurn(account(op.actor));
      if (op.drop) d.actors[op.actor]=sceneKey();
      else delete d.actors[op.actor];
      d.revision=foundry.utils.randomID();
      if (turn) {
        const next=spend(turn.state,"move");
        next.entries.at(-1)!.committed=true;
        await saveTurn(turn,next);
      }
      try {
        check();
        if (turn && activeTurn()?.identity!==turn.identity) throw new LabError("StaleTurn");
        if (!await savePackDrops(vault,JSON.stringify(d)) || !equal(dropped(vault),d)) throw new LabError("Uncertain");
      } catch (error) {
        if (turn && !equal(dropped(vault),d)) {
          const now=activeTurn();
          if (!now || now.identity!==turn.identity || now.state.revision!==turn.state.revision+1) throw new LabError("Uncertain");
          await saveTurn(requireTurn(now.stamp),{entries:turn.state.entries,revision:now.state.revision+1});
        }
        throw error;
      }
    });
  } else await commit("quarter",m?.id,log=>{
    const draft=build();
    if (draft.job && jobs(log).some(j=>j.id===draft.job?.id)) throw conflict();
    return {...draft,validateStep:check};
  });
  ui.notifications.info(say("团队操作已完成","Team order completed"));
}
