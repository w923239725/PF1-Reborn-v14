export type Eligibility="met"|"missing"|"review";
export interface PickRow {
  id:string;
  label:string;
  aliases?:readonly string[];
  group?:string;
  tags?:readonly string[];
  detail?:string;
  source?:string;
  state?:Eligibility;
  disabled?:boolean;
}
export interface PickerOptions {
  title:string;
  rows:readonly PickRow[];
  selected?:string;
  group?:string;
  placeholder?:string;
  custom?:boolean;
}
export type PickResult={id:string;custom?:string};
