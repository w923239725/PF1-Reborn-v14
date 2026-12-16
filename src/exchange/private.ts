import { checkGM } from "../lab/authority";
import type { Row } from "./contract";

const bytes = new TextEncoder();
function base64(data:Uint8Array) {
  let s="";
  for (let i=0;i<data.length;i+=8192) s+=String.fromCharCode(...data.subarray(i,i+8192));
  return btoa(s);
}
function binary(s:string) { return Uint8Array.from(atob(s),c=>c.charCodeAt(0)); }
async function derive(secret:string,salt:Uint8Array<ArrayBuffer>) {
  if (!globalThis.crypto?.subtle) throw new Error("私聊归档需要 HTTPS 或 localhost / Private archives require HTTPS or localhost");
  if (secret.length<12) throw new Error("私聊归档口令至少 12 位");
  const raw=await crypto.subtle.importKey("raw",bytes.encode(secret),"PBKDF2",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:600000,hash:"SHA-256"},raw,
    {name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
export interface Sealed {iv:string;salt:string;cipher:string}
export async function seal(row:Row,secret:string,id:string):Promise<Sealed> {
  checkGM();
  const iv=crypto.getRandomValues(new Uint8Array(12)),salt=crypto.getRandomValues(new Uint8Array(16));
  const key=await derive(secret,salt);
  const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:bytes.encode(id)},key,
    bytes.encode([row.message?.author,new Date(row.message!.at).toISOString(),row.body,...row.message!.rolls].join("\n")));
  return {salt:base64(salt),iv:base64(iv),cipher:base64(new Uint8Array(cipher))};
}
export async function unseal(value:Sealed,secret:string,id:string) {
  checkGM();
  const key=await derive(secret,binary(value.salt));
  const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:binary(value.iv),additionalData:bytes.encode(id)},key,binary(value.cipher));
  checkGM();
  return new TextDecoder().decode(plain);
}
