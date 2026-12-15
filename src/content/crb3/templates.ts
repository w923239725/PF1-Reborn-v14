import type { Automatic } from "../../spells/schema";

// Only the established resolver fields below can be selected by a new L1 entry.
type Template=Omit<Automatic,"en"|"zh"|"kind"|"action">;
const cure=(count:number,cap:number,mass=false):Template=>({
  target:mass?"many":"one",duration:0,healing:"dice",undead:true,save:"will",check:"half",
  dice:{count,faces:8,bonus:{per:1,cap}}
});
const area=(damage:"fire"|"cold"|"electricity",faces:number,cap:number):Template=>({
  target:"many",duration:0,damage,dice:{count:{per:1,cap},faces},save:"ref",check:"half",sr:true
});
export const templates=new Map<string,Template>([
  ["cure-moderate-wounds",cure(2,10)],
  ["cure-serious-wounds",cure(3,15)],
  ["cure-critical-wounds",cure(4,20)],
  ["cure-light-wounds-mass",cure(1,25,true)],
  ["cure-moderate-wounds-mass",cure(2,30,true)],
  ["cure-serious-wounds-mass",cure(3,35,true)],
  ["cure-critical-wounds-mass",cure(4,40,true)],
  ["heal-mass",{target:"many",duration:0,healing:{per:1,factor:10,cap:250},cleanse:true,undead:true,save:"will",check:"half"}],
  ["acid-splash",{target:"one",duration:0,damage:"acid",dice:{count:1,faces:3},touch:true}],
  ["ray-of-frost",{target:"one",duration:0,damage:"cold",dice:{count:1,faces:3},touch:true,sr:true}],
  ["burning-hands",area("fire",4,5)],
  ["lightning-bolt",area("electricity",6,10)],
  ["cone-of-cold",area("cold",6,15)],
  ["resistance",{target:"one",duration:10,modifiers:[{stats:["save"],type:"resistance",value:1}]}],
  ["virtue",{target:"one",duration:10,modifiers:[{stats:["temp"],type:"virtue",value:1}]}]
]);
