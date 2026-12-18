import type { Actor } from "../character/actor";
import type { Ability, Scores } from "../character/rules";

export type Save="fort"|"ref"|"will";
export interface AfflictionInput {
  name:string;kind:"poison"|"disease";unit:"round"|"minute"|"day";
  onset:number;interval:number;save:Save;dc:number;cures:number;
  target:"hp"|Ability;amount:number;
  maxSaves?:number;expiresAt?:number;
}
export interface Affliction extends AfflictionInput {
  id:string;next:number;successes:number;combat:string;
  attempts?:number;pausedAt?:number;
}
export type Regeneration="unknown"|"applies"|"absent";
export type AfflictionStatus="waiting"|"due"|"paused"|"expired"|"combat";
export type Treatment=
  | {kind:"adjust";target:"hp"|"nonlethal"|"bleed"|"temp"|"permanent"|Ability;amount:number;drain:boolean;dc:number}
  | {kind:"nonlethal";amount:number;regeneration:Regeneration}
  | {kind:"afflict";entry:AfflictionInput}
  | {kind:"save"|"remove"|"pause"|"resume";id:string}
  | {kind:"stabilize"|"bleed"|"negativeSave"|"restorePermanent"|"revive"}
  | {kind:"lesser"|"restore";ability:Ability}
  | {kind:"profile";languages:string;senses:string;diehard:boolean};
export interface DepthView {
  actor:Actor;revision:string;state:string;dead:boolean;con:number|null;hd:number;
  damage:Scores;drain:Scores;nonlethal:number;bleed:number;diehard:boolean;manualDiehard:boolean;
  temp:number;permanent:number;negativeDue:number|null;dc:number;ward:boolean;
  afflictions:(Affliction & {due:boolean;status:AfflictionStatus;canPause:boolean;canResume:boolean})[];
  afflictionClock:{now:number;round:number|null};languages:string;senses:string;
  canStabilize:boolean;canBleed:boolean;
}
export interface PartyRow {
  actor:Actor;name:string;hp:string;ac:number;saves:Record<Save,number|null>;
  perception:number|null;senseMotive:number|null;initiative:number;load:string;
  languages:string;senses:string;state:string;public:boolean;canCamp:boolean;
}
export interface CampChoice {
  ids:string[];care:boolean;watch:string;
  careIds?:string[];
  shifts?:{size:0|1|2;ids:string[]};
}
