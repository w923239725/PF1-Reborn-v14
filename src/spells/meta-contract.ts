export const adjustments={extend:1,empower:2,maximize:3,quicken:4} as const;
export type Meta=keyof typeof adjustments;
export type Preparation={spell:string;meta:Meta[]};
export interface CastPlan {
  meta:Meta[];
  base:number;
  level:number;
  action:"standard"|"full"|"swift";
  duration:number|null;
}
