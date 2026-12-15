import type { Scheme, Switch } from "./loadout";

export function stanceValues(keys:Switch[],bab:number,style:Scheme["style"],touch=false,acrobatics=0) {
  if (!Number.isInteger(bab) || bab<0 || bab>100) throw new RangeError("BAB");
  const step=1+Math.floor(bab/4);
  const ranged=style==="bow";
  const power=!ranged && keys.includes("power");
  const aim=ranged && !touch && keys.includes("aim");
  const expertise=!ranged && keys.includes("expertise");
  const defensive=keys.includes("defensive");
  const factor=style==="twoHanded"?3:["offHand","secondary"].includes(style)?1:2;
  return {
    attack:-step*(Number(power || aim)+Number(expertise))-(defensive?4:0),
    damage:touch?0:power?step*factor:aim?step*2:0,
    dodge:(expertise?step:0)+(defensive?(acrobatics>=3?3:2):0)
  };
}
