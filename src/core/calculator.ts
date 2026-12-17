import { z } from "zod";
import { cn, stamp, type Actor } from "../character/actor";
import { confirm, input } from "../spells/display";
import { requireDirector } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { hazardSchema, type Hazard } from "./types";
import { readHazard } from "./hazard-store";
import { saveHazard } from "./hazard";

const design=z.strictObject({
  kind:z.enum(["mechanical","device","spell"]),level:z.int().min(0).max(9),
  multiple:z.boolean(),rounds:z.int().min(1).max(999),extraCR:z.int().min(0).max(99),
  materials:z.int().min(0).max(10000000),fees:z.int().min(0).max(10000000)
});
const dcMod=(n:number)=>n<=15?-1:n<=20?0:n<=25?1:n<30?2:3;
// CRB tables 13–3 through 13–5, https://www.aonprd.com/Rules.aspx?ID=284
export function estimate(h:Hazard,options:z.infer<typeof design>) {
  hazardSchema.parse(h);
  const {kind,level,multiple,rounds,extraCR,materials,fees}=design.parse(options);
  const average=h.count*(h.faces+1)/2+h.flat;
  const damage=Math.round(average/10)*(multiple?2:1)*rounds;
  if (kind!=="mechanical") {
    if (kind==="device" && h.reset==="manual") throw new LabError("Manual");
    const auto=h.reset==="auto";
    const price=kind==="spell"?0:h.cl*(level||0.5)*(auto?500:50)+materials*(auto?100:1);
    return {average,damage,cr:1+Math.max(level,damage),price:price+fees,dc:25+level};
  }
  if (h.attack!==null && h.attack>20) throw new LabError("Manual");
  const attack=h.attack===null?0:(h.attack<=0?-2:h.attack<=5?-1:h.attack<=10?0:h.attack<=15?1:2)+Number(h.touch);
  const cr=dcMod(h.perception)+dcMod(h.disable)+(h.save==="none"?0:dcMod(h.dc))+attack+damage+
    Number(h.reset==="auto")+Number(multiple && !average)+extraCR;
  const price=cr*(h.reset==="auto"?1500:h.reset==="none"?500:1000)+materials*(h.reset==="auto"?20:1)+fees;
  return {average,damage,cr,price:cr>0?price:null,dc:null};
}

export async function openCalculator(a:Actor) {
  requireDirector();
  const expected=stamp(a),h=await readHazard(a);
  const say=(zh:string,en:string)=>cn()?zh:en;
  const field=(label:string,k:string,n:number,max:number)=>`<label>${label}<input type="number" name="${k}" value="${n}" min="${k==="rounds"?1:0}" max="${max}" required></label>`;
  const title=say("陷阱试算 · 核心规则书 13–3 至 13–5","Trap estimate · CRB 13–3 to 13–5");
  const data=await input(title,`<p>${say("取已保存的命中、豁免、伤害、重置和施法等级。魔法装置按单个法术估算，其他法术与雇佣费另计。","Uses saved checks, damage, reset and CL. Single spell; add other spell and hiring costs separately.")}</p>
    <select name="kind"><option value="mechanical">${say("机械","Mechanical")}</option><option value="device">${say("魔法装置（一次或自动）","Magic device (one-shot or automatic)")}</option><option value="spell">${say("法术陷阱","Spell trap")}</option></select>
    ${field(say("最高环级","Highest spell level"),"level",1,9)}${field(say("伤害持续轮数","Damage rounds"),"rounds",1,999)}
    <label><input type="checkbox" name="multiple">${say("多目标","Multiple targets")}</label>
    ${field(say("机械其他修正 CR（接近触发、特殊效果等）","Other mechanical CR modifiers"),"extraCR",0,99)}
    ${field(say("材料或附加物品 gp","Materials or components gp"),"materials",0,10000000)}
    ${field(say("另计费用 gp","Additional fees gp"),"fees",0,10000000)}`);
  if (!data) return;
  const result=estimate(h,design.parse({...data,multiple:data.multiple===true,level:Number(data.level),rounds:Number(data.rounds),
    extraCR:Number(data.extraCR),materials:Number(data.materials),fees:Number(data.fees)}));
  if (result.price===null || result.cr>100) throw new LabError("Manual");
  if (await confirm(title,`${say("平均伤害","Mean damage")} ${result.average} · CR +${result.damage}\nCR ${result.cr} · ${result.price} gp`+
      (result.dc?` · DC ${result.dc}`:"")+`\n${say("填入 CR 和魔法侦测/解除 DC？不扣款。","Apply CR and magic detection/disarm DCs? No charge.")}`))
    await saveHazard(a,expected,{...h,cr:result.cr,...(result.dc && {perception:result.dc,disable:result.dc})});
}
