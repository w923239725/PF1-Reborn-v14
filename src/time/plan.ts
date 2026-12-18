import type { Job } from "../economy/ledger";

export const jumps=[6,60,600,3600,28800,86400] as const;
export const periods=[
  {key:"dawn",hour:6,darkness:.35,cn:"黎明",en:"Dawn"},
  {key:"morning",hour:8,darkness:.1,cn:"上午",en:"Morning"},
  {key:"noon",hour:12,darkness:0,cn:"正午",en:"Noon"},
  {key:"afternoon",hour:14,darkness:.05,cn:"下午",en:"Afternoon"},
  {key:"dusk",hour:18,darkness:.55,cn:"黄昏",en:"Dusk"},
  {key:"night",hour:20,darkness:.9,cn:"夜晚",en:"Night"}
] as const;
export type Period=typeof periods[number]["key"];
export type Jump="explore"|"travel"|"dusk"|"night"|"dawn";
export const dayNumber=(seconds:number)=>Math.floor(seconds/86400)+1;
export const periodAt=(seconds:number)=>periods.filter(p=>p.hour*3600<=seconds%86400).at(-1)??periods[5];
export const inEncounter=()=>!!game.combat?.started || [...game.combats].some(c=>c.started);
export function clockRevision() {
  const setting=game.settings.storage?.get("world")?.getSetting("core.time");
  return setting?.id && setting._stats.modifiedTime!=null?`${setting.id}:${setting._stats.modifiedTime}`:"";
}
export function clockText(seconds:number) {
  return [3600,60,1].map((unit,i)=>String(Math.floor(seconds/unit)%(i?60:24)).padStart(2,"0")).join(":");
}
export function jumpTo(from:number,jump:Jump) {
  if (jump==="explore" || jump==="travel") return from+(jump==="explore"?600:3600);
  const phase=periods.find(p=>p.key===jump);
  if (!phase) return NaN;
  const target=(dayNumber(from)-1)*86400+phase.hour*3600;
  return jump==="dawn" || target<=from?target+86400:target;
}
export interface Work {actor:string;id:string;name:string;days:number[];hours:number;stop?:"spell"|"check"}
export function workPlan(from:number,to:number,queue:Job[]) {
  const work:Work[]=[];
  if (to<=from) return work;
  const actors=new Set(queue.map(j=>j.actor));
  for (const actor of actors) {
    const all=queue.filter(j=>j.actor===actor);
    const active=all.find(j=>j.state==="working")??all.filter(j=>j.state==="queued").sort((a,b)=>a.start-b.start)[0];
    if (!active) continue;
    const result:Work={id:active.id,name:active.name,actor,days:[],hours:active.hours};
    let day=Math.max(active.start,Math.floor(from/86400),...all.map(j=>j.day===null?0:j.day+1));
    while (result.hours<active.quote.hours) {
      const hours=Math.min(8,active.quote.hours-result.hours);
      if (result.days.length && result.hours+hours===active.quote.hours && day*86400<=to) {result.stop="check";break;}
      if (Math.max(day*86400,from)+hours*3600>Math.min(to,(day+1)*86400)) {
        if (day===Math.floor(from/86400) && (day+1)*86400<to) {day++;continue;}
        break;
      }
      if (active.recipe.spell || result.hours+hours===active.quote.hours) {
        result.stop=active.recipe.spell?"spell":"check";
        break;
      }
      result.days.push(day++);
      result.hours+=hours;
    }
    if (result.stop || result.days.length) work.push(result);
  }
  return work;
}
