import type { Actor } from "../character/actor";
import type { Derived } from "../character/rules";
import type { playMode } from "../ux/exploration";

export type Run=(value?:string)=>unknown;
export interface Cell {
  text:string;
  detail?:string;
  image?:string;
  run?:Run;
  quick?:Run;
  active?:boolean;
  disabled?:boolean;
  input?:"number"|"text"|"notes"|"select";
  min?:number;
  options?:readonly {value:string;label:string}[];
  value?:string;
  tone?:"muted"|"success"|"danger";
  progress?:{value:number;max:number};
}
export type Cells=Record<string,Cell|undefined>;
export interface SheetRow {id:string;cells:Cells;children?:SheetRow[]}
export interface SheetGroup {
  id:string;title:string;summary?:string;tools?:Cells;rows:SheetRow[];
  book?:string;open?:boolean;
}
export interface WidgetData {
  fields?:Cells;
  groups?:SheetGroup[];
  books?:{id:string;title:string;fields:Cells}[];
}
export type SlotDef=readonly [id:string,cn:string,en:string];
export interface WidgetDef {
  id:string;cn:string;en:string;
  fields?:readonly SlotDef[];
  columns?:readonly SlotDef[];
  tools?:readonly SlotDef[];
}

// This context is private to the projection. Only text, scalar values and
// capability-checked commands reach the renderer, never documents.
export interface SheetContext {
  actor:Actor;
  viewer:LabUser;
  hero?:Derived & {woundPenalty:number};
  breakdowns?:ReturnType<typeof import("../character/breakdown").sheetBreakdowns>;
  effects?:ReturnType<typeof import("../depth/service").modifiers>;
  items:readonly foundry.documents.Item[];
  editable:boolean;
  gm:boolean;
  mode:ReturnType<typeof playMode>;
  say:(cn:string,en:string)=>string;
  verify:()=>void;
  refresh:()=>void;
  browse:(type:string,book?:string,level?:number)=>unknown;
  roll:(name:string,bonus:number,detail?:string)=>Promise<void>;
}
