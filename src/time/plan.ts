import type { Job } from "../economy/ledger";

export const jumps=[6,60,600,3600,28800,86400] as const;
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
