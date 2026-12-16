import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";
import { MANUAL_COPY, offlineMediaIssue, normalizeMedia, type Media } from "../media";
import { sha, validReference } from "../contract";
import { string } from "./fields";
import { mediaReference, type Generation } from "./generations";

export function assets(files:Map<string,Uint8Array>,id:string,module:boolean,generation?:Generation) {
  const paths=new Map<string,Uint8Array|undefined>();
  const prefix=`${module?"modules":"worlds"}/${id}/`;
  function path(value:unknown,notes:string[]) {
    const input=string(value);
    if (!input) return;
    const normalized=normalizeMedia(mediaReference(input,generation));
    if (!normalized) {notes.push("外部或不安全媒体未引入");return;}
    const clean=decodeURIComponent(normalized);
    const scoped=/^(?:worlds|modules|systems|icons)\//i.test(clean) || !module && /^data\//i.test(clean);
    const relative=clean.startsWith(prefix)?clean.slice(prefix.length):clean;
    const data=!scoped || clean.startsWith(prefix)?files.get(relative):undefined;
    const local=`pf1-offline/${module?"mod":"src"}-${id}/${relative.split("/").map(encodeURIComponent).join("/")}`;
    const key=data?normalizeMedia(local):normalized;
    if (!key) {notes.push("不安全媒体未引入");return;}
    if (paths.has(key) && paths.get(key)!==data) throw new Error("Ambiguous offline media path");
    paths.set(key,data);
    return key;
  }
  async function collect(include:boolean) {
    const media:Media[]=[],content:Record<string,Uint8Array>=Object.create(null);
    let total=0,included=0;
    for (const [key,bytes] of paths) {
      const entry:Media={path:key,size:bytes?.length??null,sha256:null,included:false,issue:""};
      media.push(entry);
      if (!bytes) {entry.issue=MANUAL_COPY;continue;}
      entry.issue=offlineMediaIssue(key,bytes,total,included);
      if (entry.issue) continue;
      entry.sha256=await sha(bytes);
      if (!include) {entry.issue=MANUAL_COPY;continue;}
      const target=`media/${entry.sha256}`;
      if (!content[target]) total+=bytes.length;
      content[target]=bytes;
      entry.included=true;
      included++;
    }
    return {media,content};
  }
  return {path,collect};
}
export type Assets=ReturnType<typeof assets>;

// A detached parser works identically in Node and the browser. Never hydrate legacy HTML.
export function plain(value:unknown,assets:Assets,notes:string[],formatted=false) {
  const html=string(value);
  if (!html) return "";
  if (html.length>2_000_000) throw new Error("Document text exceeds limit");
  const parts:string[]=[];
  const walk=(n:DefaultTreeAdapterTypes.Node,depth:number)=>{
    if (depth>128) throw new Error("Document nesting exceeds limit");
    if (n.nodeName==="#text" && "value" in n) {
      parts.push(formatted?n.value.replaceAll("&","&amp;").replaceAll("<","&lt;"):n.value);
      return;
    }
    let tag="";
    if ("tagName" in n) {
      if (/^(script|style|button|input|form|iframe|object|svg|template|noscript|embed|math)$/.test(n.tagName)) return;
      const attr=(key:string)=>n.attrs.find(a=>a.name===key)?.value??"";
      if (/(?:^|\s)(?:secret|gm-only|gm-sensitive-data)(?:\s|$)/i.test(attr("class")) ||
          /^(gm|owner|self)$/i.test(attr("data-visibility"))) {
        if (!notes.includes("已隔离受限内容")) notes.push("已隔离受限内容");
        return;
      }
      if (/^(img|video|audio|source)$/.test(n.tagName)) {
        const src=assets.path(attr("src"),notes);
        if (src) parts.push(`\n[media:${src.replaceAll("]","%5D")}]\n`);
        if (src || n.tagName==="img" || n.tagName==="source") return;
      }
      const uuid=attr("data-uuid");
      if (validReference(uuid)) parts.push(`@UUID[${uuid}] `);
      if (formatted && /^(strong|b|em|i|u|s|code|sub|sup)$/.test(n.tagName)) {
        tag=n.tagName;
        parts.push(`<${tag}>`);
      }
    }
    if ("childNodes" in n) for (const child of n.childNodes) walk(child,depth+1);
    if (tag) parts.push(`</${tag}>`);
    if (/^(p|br|div|li|h[1-6]|tr)$/.test(n.nodeName)) parts.push("\n");
  };
  walk(parseFragment(html),0);
  return parts.join("").trim().replace(/\n{3,}/g,"\n\n");
}
