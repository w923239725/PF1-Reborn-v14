import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

// Map previews must also work over LAN HTTP, without a Web Crypto context.
export function digest(snapshot:unknown) {
  return bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(snapshot))));
}
export const spatialStamp:(snapshot:string)=>string=digest;
