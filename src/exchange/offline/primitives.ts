export type Raw=Record<string,unknown>;
export const object=(v:unknown):v is Raw=>!!v && typeof v==="object" && !Array.isArray(v);
export const dict=(v:unknown):Raw=>object(v)?v:{};
export const list=(v:unknown):Raw[]=>Array.isArray(v)?v.filter(object):[];
export const string=(v:unknown)=>typeof v==="string"?v.trim():"";
export function number(v:unknown) {
  const n=typeof v==="string" && /^-?\d+(?:\.\d+)?$/.test(v.trim())?Number(v):v;
  return typeof n==="number" && Number.isFinite(n)?n:null;
}
export function int(v:unknown,min=-10000000,max=1000000000) {
  const n=number(v);
  return n!==null && Number.isSafeInteger(n) && n>=min && n<=max?n:null;
}
