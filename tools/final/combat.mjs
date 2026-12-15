// Browser replay driver for a fresh copy of the fixture world only.
const k="pf1-reborn";
export const wait=ms=>new Promise(r=>setTimeout(r,ms));
export const last=s=>[...document.querySelectorAll(s)].at(-1);
export const dlg=()=>last("dialog[open]");
export const card=()=>last(".reborn-resolution");
export const member=name=>game.combat.turns.find(t=>t.name===name);
export const hp=name=>member(name).actor.system.hp.value;
export const log=()=>game.combat.getFlag(k,"events")??[];
export const state=()=>!game.combat?{scene:game.scenes.active?.name,dialog:dlg()?.innerText.slice(0,180)}:
  ({turn:game.combat.combatant?.name,round:game.combat.round,events:log().length,phase:log().at(-1)?.phase,
  hp:game.combat.turns.map(t=>[t.name,t.actor.system.hp.value,t.actor.system.hp.temp]),dialog:dlg()?.innerText.slice(0,180),
  warning:last("#notifications")?.innerText.slice(0,170)});
export function check(ok,reason) {
  if(!ok)throw Error(`${reason} · ${JSON.stringify(state())}`);
}
export async function until(fn,why) {
  for(let n=0;n<80;n++){const v=fn();if(v)return v;await wait(65)}
  check(false,why);
}
export async function click(el,delay=300) {
  check(game.user.isGM && game.scenes.active.name.startsWith("封板 · ") && el && !el.disabled,`Inactive control ${el?.textContent}`);
  el.click();await wait(delay);
}
export function set(key,value) {
  const el=dlg().querySelector(`[name="${key}"]`);
  check(el,`Missing ${key}`);
  if(typeof value==="boolean")el.checked=value;
  else {el.value=String(value);check(el.value===String(value),`${key}: ${value}`)}
  for(const type of ["input","change"])el.dispatchEvent(new Event(type,{bubbles:true}));
}
export async function accept(fields={},action="ok") {
  const form=await until(dlg,"Dialog");
  for(const [key,val] of Object.entries(fields))set(key,val);
  await click(form.querySelector(`[data-action="${action}"]`),500);
}
export async function turn(name,round=game.combat.round) {
  const c=game.combat,turn=c.turns.indexOf(member(name));
  check(turn>=0 && c.scene.name.startsWith("封板 · ") && game.user.isGM,"Turn");
  await c.update({round,turn});
  await wait(400);
  check(game.combat.combatant.name===name,"Turn identity");
}
export async function begin(name) {
  const scene=game.scenes.getName(`封板 · ${name}`),c=game.combats.find(v=>v.scene===scene);
  check(game.user.isGM && scene && c && !c.started && game.world.id==="reborn-lab","Not a fresh replay");
  await scene.activate();
  await until(()=>canvas.ready && canvas.scene===scene,"Canvas");
  await c.activate();
  await ui.combat.initialize({combat:c});
  await c.startCombat();
  await wait(600);
  check(game.combat===c && c.round===1,"Combat");
  return state();
}
export function target(...names) {
  for(const t of [...game.user.targets])t.setTarget(false,{releaseOthers:false});
  names.forEach((n,i)=>member(n).token.object.setTarget(true,{releaseOthers:!i}));
}
export const bar=key=>click(document.querySelector(`.reborn-turn [data-reborn-turn="${key}"],.reborn-turn [data-reborn="${key}"]`));
export async function fixed(sequence,run) {
  const original=CONFIG.Dice.randomUniform,dice=sequence.slice();
  try {
    CONFIG.Dice.randomUniform=()=>{
      check(dice.length,"Extra die");
      const [result,faces=20]=dice.shift();
      return (faces-result+.5)/faces;
    };
    await run();
    check(!dice.length,`Unused dice ${JSON.stringify(dice)}`);
  } finally {CONFIG.Dice.randomUniform=original}
}
export const hit=(d,confirm,values,faces=6,extras=[])=>[[d],[confirm],...values.map(v=>[v,faces]),...extras.map(v=>[v,6]),[85,100]];
export async function strike(name,rolls,full=false) {
  const before=card();
  target(name);
  await fixed(rolls,async()=>{
    await bar(full?"fullAttack":"Quick");
    await until(()=>card()!==before && card()?.querySelector("[data-reborn=applyCard]"),"Attack card");
  });
  return card().textContent;
}
export async function adjust(data,index=0) {
  const row=card().querySelectorAll("details")[index];
  row.open=true;
  await click(row.querySelector("[data-reborn=adjust]"));
  await accept(data);
  return card().textContent;
}
export async function apply(undo=false) {
  const n=log().length;
  await click(card().querySelector(`[data-reborn=${undo?"undoCard":"applyCard"}]`));
  await until(()=>log().length===n+Number(!undo) && log().at(-1)?.phase===(undo?"undone":"done"),"Receipt");
  await wait(260);
}
export async function first() {
  const head=()=>member("红").actor.getFlag(k,"m1Head"),prior=head();
  const miss=await strike("红",hit(3,8,[6,2],6,[3]));
  check(!card().querySelector("[data-reborn=trip]") && miss.includes("14"),"Miss");
  await apply();
  check(head()===prior && hp("红")===15,"Miss changed HP");
  await apply(true);
  const bite=await strike("红",hit(10,8,[6,2],6,[3]));
  check(bite.includes("HP → 7"),"Precision");
  const immune=await adjust({precisionImmune:true});
  check(immune.includes("HP → 10"),"Immunity");
  await fixed([[10]],()=>click(card().querySelector("[data-reborn=trip]"),550));
  const trip=card().textContent;
  check(trip.includes("16 / CMD 17"),"Trip");
  await apply();
  check(hp("红")===10,"Bite HP");
  return {miss,bite,trip};
}
export async function duel() {
  await turn("银针");
  const n=log().length;
  await bar("step");await accept({direction:4});
  if(dlg())await accept({},"yes");
  await until(()=>member("银针").token.y===500,"Step");
  check(n===log().length,"AoO during step");
  const thrust=await strike("红",hit(20,6,[6,6]));
  check(thrust.includes("16") && thrust.includes("HP → 9"),"Confirm failed");
  const immune=await adjust({criticalImmune:true});
  check(immune.includes("HP → 9"),"Critical immunity");
  await apply();
  for(const [who,to,die,expected] of [["紫","银针",16,39],["红","银针",7,39],["粉","灰爪",4,37]]) {
    await turn(who);
    await strike(to,hit(die,8,[6,6]));
    await apply();check(hp(to)===expected,who);
  }
  return {thrust,immune,...state()};
}
export async function flank() {
  await turn("鸦羽");
  const snapshot=()=>["紫","红","粉","蓝"].map(hp).concat(game.actors.getName("枯骨刺客").system.hp.value).join();
  let before,after;
  for(const undo of [true,false]) {
    before=await strike("粉",hit(6,10,[2,6,4,5]));
    check(before.includes("16") && before.includes("HP → 30"),"Flank");
    after=await adjust({morale:1});
    check(after.includes("17") && after.includes("HP → 16"),"Cold iron");
    await apply();
    check(snapshot()==="11,9,16,30,30","Independent HP");
    if(undo){await apply(true);check(snapshot()==="11,9,30,30,30","Undo")}
  }
  return {before,after,...state()};
}

const boss="深渊触手巨蛇",hunter="林猎",tank="铁誓",wind="风灵剑士",mage="焰织",tester="试剑者";
const summary=name=>game.system.api.v1.getActorSummary(member(name).actor.id);
const spent=(a,key)=>a.system.spellSlots[key].spent.length;
export async function spell(re,names,dice=[],fields={}) {
  target();
  await bar("Cast");
  const o=[...dlg().querySelector('[name=choice]').options].find(v=>re.test(v.text));
  check(o,`Missing spell ${re}`);
  set("choice",o.value);
  const prior=card();
  await fixed(dice,async()=>{
    await accept({...Object.fromEntries(names.map(n=>["t"+member(n).id,true])),...fields});
    await until(()=>card()!==prior && card()?.querySelector("[data-reborn=applyCard]"),"Spell card");
  });
  return card().textContent;
}
export async function hold(release=false) {
  await bar("Relations");
  await accept({kind:release?"release":"grapple",source:member(boss).id,target:member(hunter).id,limb:!release});
  await accept({},"yes");
  check(summary(hunter).conditions.includes("grappled")!==release,"Grab");
}
export async function setupBoss() {
  await turn(mage,1);
  await spell(/弱能术/,[hunter],[[2,4],[17]]);
  await apply();
  check(hp(hunter)===122 && member(hunter).actor.system.hp.max===122,"Drain");
  await apply(true);
  check(hp(hunter)===132 && member(hunter).actor.system.hp.max===132,"Undo drain");
  await spell(/弱能术/,[hunter],[[2,4],[17]]);
  await apply();
  await turn(mage,2);
  const haste=await spell(/加速术/,[hunter,tank]);
  check(haste.includes("extraAttack 1") && haste.includes("10 轮"),"Haste");
  await apply();
  await hold();
  await turn(hunter,3);
  check(document.querySelector("[data-reborn-turn=walk]").disabled,"Grappled movement");
  return summary(hunter).hp;
}
export async function series() {
  const rolls=[16,14,19].flatMap(n=>hit(n,13,[3,4,2,5],6,[2,3])).concat(hit(8,13,[4,5],8));
  const pre=await strike(boss,rolls,true);
  check(pre.includes("额外一击") && pre.includes("= 22 · 失败"),"Haste and original confirmation");
  const post=await adjust({adjustment:5},2);
  check(post.includes("= 27 · 成功") && post.includes("待应用伤害 87") && hp(boss)===160,"Critical preview");
  await apply();
  check(hp(boss)===73,"Bane once");
  return post.split("\n").filter(x=>/确认骰|DR\/|额外一击/.test(x));
}
async function rush(n) {
  await turn(n);
  target(boss);
  await bar("Battle");
  await accept({command:"rush",source:member(n).id,target:member(boss).id});
  check(dlg().innerText.includes("冲锋"),"Charge");
}
async function chargeRoll(d) {
  await fixed(hit(d,11,[4,5],8),async()=>{
    await accept({},"yes");
    await until(()=>dlg()?.querySelector("[name=die]"),"Attack after charge");
  });
  const detail=dlg().innerText;
  await accept({},"yes");
  await wait(450);
  return detail;
}
export async function charges() {
  await rush(wind);
  await accept({},"yes");
  await until(()=>dlg()?.innerText.includes("借机攻击"),"Opportunity");
  check(member(wind).token.x===800,"Paused at ten feet");
  await fixed(hit(12,8,[4,5],8),()=>accept({},"yes"));
  await accept({},"yes");
  await until(()=>dlg()?.innerText.includes("继续移动"),"Continue");
  const a=await chargeRoll(1);
  check(hp(wind)===51 && a.includes("自然 1") && a.includes("未命中 · 18") && hp(boss)===73,"Natural one");
  await rush(tank);
  const b=await chargeRoll(12);
  check(b.includes("morale · 2 / 2 → 2") && b.includes("近战夹击 +2") && b.includes("= 33") && hp(boss)===71,"Stacking");
  return [hp(wind),hp(boss),b.split("\n").filter(v=>/→ [23]$|= 33|夹击/.test(v))];
}
export async function gaze() {
  await turn(boss);
  if(game.settings.get(k,"settlement")!=="auto")await bar("mode");
  target(hunter,tank);
  const n=log().length;
  await fixed([[6,6],[6,6],[6,6],[6,6],[3],[17]],async()=>{
    await click(last(".reborn-turn [data-reborn=technique]"));
    await until(()=>log().length===n+1 && log().at(-1).phase==="done","Gaze");
  });
  await wait(500);
  check(summary(hunter).conditions.includes("shaken") && hp(hunter)===98 &&
    hp(tank)===96 && member(tank).actor.system.hp.temp===13 && !summary(tank).conditions.includes("shaken"),"Gaze targets");
  return card().textContent;
}
export async function meta(spontaneous=false) {
  if(game.settings.get(k,"settlement")!=="chat")await bar("mode");
  const name=spontaneous?"焰织·自发对照":mage,key=spontaneous?"sorcerer-5":"wizard-5";
  await turn(name);
  const a=member(name).actor,original=()=>JSON.stringify(a.items.filter(i=>i.type==="spell").map(i=>i.toObject()));
  const before=original();
  const fire=()=>spell(/火球术.*强效.*3 → 5/,[boss],[...Array.from({length:10},()=>[3,6]),[4],[16]]);
  const pre=await fire();
  check(pre.includes("通过 SR") && pre.includes("豁免失败") && pre.includes(spontaneous?"整轮":"标准") &&
    !spent(a,key) && hp(boss)===71,"Empowered preview");
  await apply();check(spent(a,key)===1 && hp(boss)===36,"Empowered");
  await apply(true);check(!spent(a,key) && hp(boss)===71,"Undo empowered");
  if(!spontaneous){await fire();await apply()}
  const n=spent(a,key),v=hp(boss);
  const quick=await spell(/魔法飞弹.*瞬发.*1 → 5/,[boss],[[15],...[1,2,3,4,2].map(v=>[v,4])],{["m"+member(boss).id]:5});
  check(quick.includes("迅捷") && spent(a,key)===n,"Quickened preview");
  await apply();check(spent(a,key)===n+1 && hp(boss)===v-17,"Quickened");
  await apply(true);
  check(spent(a,key)===n && hp(boss)===v && original()===before,"Undo quickened");
  return [key,pre.slice(0,98),quick.slice(0,95),n,v];
}
export async function stairs() {
  await hold(true);
  await turn(mage,4);
  const t=member(mage).token,level=t.level;
  await t.move({x:1400,y:400},{animate:false});
  await until(()=>t.level!==level && t.elevation===20,"Stairs");
  await turn("楼上守卫");
  const aura=await spell(/祝福术/,[],[],{region:game.combat.scene.regions.getName("楼上祝福").id});
  check(aura.includes(mage) && !aura.includes(hunter) && !aura.includes(tank),"Plane isolation");
  await apply();
  await turn(mage,5);
  const n=log().length;
  await bar("walk");await accept({direction:2,cells:1});await accept({},"yes");
  await until(()=>t.x===1200 && !dlg(),"Walk over boss");
  check(n===log().length,"Cross-level AoO");
  await t.move({x:1100,y:700},{animate:false});await wait(550);
  await click(last("[data-reborn=passage]"));await accept({action:"return"});
  await accept({},"yes");
  await until(()=>t.level===level && t.elevation===0,"Return");
  return [aura.slice(0,110),t.level,t.x,t.y];
}
export async function sizes() {
  await turn(mage,6);
  const a=member(tester).actor,die=()=>`${a.system.damage.count}d${a.system.damage.faces}`;
  const result=[];
  for(const [i,p] of a.system.loadout.profiles.entries()){
    if(i)await a.update({"system.loadout.active":p.id});
    await wait(320);result.push(die());
    await spell(/变巨术/,[tester],[],{room:true,willing:true});
    await apply();result.push(die());
    if(i<2){await apply(true);result.push(die())}
  }
  const toggle=async(name,enabled)=>{
    await a.items.getName(name).update({"system.enabled":enabled});await wait(380);result.push(die());
  };
  await toggle("重铅刃",true);await toggle("冲击 Impact",true);
  await turn(tester);
  const preview=await strike(boss,hit(7,10,[3,3,3,2,2,2]));
  check(preview.includes("被压制: 冲击 Impact") && preview.includes("1d8 → 3d6"),"Suppression");
  await click(card().querySelector("[data-reborn=discardCard]"));
  await toggle("冲击 Impact",false);await toggle("重铅刃",false);
  await bar("UndoEvent");await accept({},"yes");await wait(420);result.push(die());
  check(result.join()==="3d6,4d6,3d6,4d6,6d6,4d6,1d8,2d6,3d6,3d6,3d6,2d6,1d8","Size ladder");
  return result;
}
export async function healing() {
  const a=member(mage).actor,w=a.items.getName("治疗轻伤魔杖");
  const slots=JSON.stringify(a.system.spellSlots);
  const pair=()=>[w.system.product.charges,hp(hunter)];
  const result=[pair()];
  for(const d of [5,6,7]){
    await turn(mage,d+2);
    target(hunter);await bar("Device");await accept({id:w.id});
    await fixed([[d,8]],()=>accept({qualification:"GM 已核准 UMD 成功"}));
    await accept();
    check(dlg().innerText.includes("不扣角色法术位"),"Wrong confirmation");
    await accept({},"yes");await wait(350);result.push(pair());
  }
  await bar("UndoDevice");await accept({},"yes");await wait(350);result.push(pair());
  check(result.join()==="50,98,49,104,48,111,47,119,48,111" && JSON.stringify(a.system.spellSlots)===slots,"Wand and HP");
  return result;
}
