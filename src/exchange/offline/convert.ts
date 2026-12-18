import { groups, offlineExporter, readZip, readTransferFiles, transferFiles, validReference, type Data, type Manifest } from "../contract";
import { planBundle } from "../bundle";
import { mediaCategories } from "../visual";
import { decodeSourceZip, sourceZipKind } from "../zip";
import { assets, plain } from "./assets";
import { actorData, dict, int, itemData, list, number, string, system, title, tokenActor, tokenHealthFields,
  unidentifiedShell, type Raw } from "./fields";
import { sceneData, tokenPlacement } from "./scene";
import { legacyLinks, textResult, type Generation } from "./generations";
import { prototypeVisual, texture } from "../visual";
import { id, NeedsCli, readSource, type DocumentType, type LevelReader } from "./source";
import { actorCore, isSpecialActor, tokenCore } from "../core";
import { actorOverrides } from "../pf1-actor";

const group:Record<DocumentType,Data["group"]>={
  Actor:"actors",Item:"items",Scene:"scenes",JournalEntry:"journals",RollTable:"tables",
  Playlist:"playlists",Folder:"folders",Macro:"archive",Adventure:"archive"
};
function referenceValue(value:unknown):string {
  const v=dict(value).value??value;
  return (typeof v==="number"?String(v):string(v)).slice(0,80);
}
async function projectSource(files:Map<string,Uint8Array>,include=false,readLevel?:LevelReader,override?:Generation) {
  const source=await readSource(files,readLevel,override);
  const cross=source.sourceSystem!=="pf1";
  const orphaned=new Set<string>();
  const media=assets(source.files,source.world,source.module,source.generation);
  const relink=legacyLinks(source.generation,source.sources);
  const rows:Data[]=[];
  const actors=new Map(source.sources.filter(s=>s.kind==="Actor" && !s.pack).map(s=>[id(s.doc._id),s.doc]));
  const qualified=(kind:string,key:unknown,pack?:string)=>`${pack?pack+".":""}${kind}.${id(key)}`;
  const modules=source.modules;
  function inventory(doc:Raw) {
    const keys=Object.keys(dict(doc.flags)).filter(k=>k!=="pf1" && k!=="core" && /^[\w-]{1,128}$/.test(k));
    for (const key of keys) if (!modules.has(key)) modules.set(key,"");
    return keys;
  }
  function push(row:Data) {
    if (rows.length>=100000) throw new Error("Source exceeds 100000 records");
    row.notes=[...new Set(row.notes)];
    row.links=[...new Set(row.links.filter(validReference))];
    rows.push(row);
  }
  for (const a of source.adventures) inventory(a);
  for (const pack of source.catalog) push({kind:"Pack",group:"packs",uuid:pack.uuid,name:title(pack.name),subtype:pack.type,notes:[],links:[]});
  function project(kind:Exclude<DocumentType,"Adventure">|"Token",doc:Raw,pack?:string,parent?:Data,scene?:Raw) {
    const notes:string[]=[],links:string[]=[];
    const uuid=qualified(kind,doc._id,parent?.uuid??pack);
    const mediaPath=(value:unknown)=>media.path(value,notes);
    const body=(value:unknown,formatted=false)=>{
      const text=relink(plain(value,media,notes,formatted),formatted);
      for (const m of text.matchAll(/@UUID\[([\w.-]+)\]/g)) if (validReference(m[1])) links.push(m[1]);
      return text;
    };
    const row:Data={uuid,kind,name:title(doc.name),subtype:string(doc.type).slice(0,512),links,notes,
      group:parent?.group??(pack?"packs":kind==="Token"?"scenes":group[kind]),pack,
      parent:parent?.uuid??(doc.folder?qualified("Folder",doc.folder,pack):undefined)};
    if (kind==="Item" && unidentifiedShell(row,source.sourceSystem,doc)) {
      push(row);
      return;
    }
    if (source.collisions.has(doc)) notes.push("同源 ID 已去重：优先世界原件，其次对应系统专用合集，未覆盖");
    const extra=inventory(doc);
    if (extra.length) notes.push(`已隔离模块设置 ${extra.length} 项`);
    if (list(doc.effects).length) notes.push("旧效果只保留核对提示，不执行");
    const s=system(doc);
    switch (kind) {
      case "Folder":
        if (!doc.folder && doc.parent) row.parent=qualified("Folder",doc.parent,pack);
        break;
      case "Macro":
        row.name="Macro";row.subtype=doc.type==="chat"?"chat":"script";
        notes.push("宏已隔离，不携带命令");break;
      case "Actor": {
        row.img=mediaPath(doc.img);
        row.core=actorCore(doc,source.sourceSystem,notes);
        const proto=dict(doc.prototypeToken??doc.token);
        const prototype=doc.prototypeToken || doc.token?prototypeVisual(proto,mediaPath):undefined;
        const details=dict(s.details);
        if (cross) {
          row.body=body(string(dict(details.biography).value)||string(details.biography)||string(details.publicNotes)||
            string(dict(s.description).value)||string(s.description));
          row.foreign={system:source.sourceSystem,prototype,size:referenceValue(dict(s.traits).size??s.size??dict(s.attributes).size),
            level:referenceValue(details.level??s.level),cr:referenceValue(details.cr??s.cr??details.challengeRating),
            summary:(row.body??"").slice(0,1000)};
          notes.push("异系统角色：仅保留参考资料与已确认的核心字段，不转换一般战斗数值");
        } else {
          row.actor=actorData(doc,notes);
          if (prototype) {
            row.actor.prototype=prototype;
            row.actor.offline!.portrait=prototype.src;
          }
          row.body=body(dict(details.biography).value);
        }
        for (const item of list(doc.items)) project("Item",item,pack,row);
        break;
      }
      case "Item": {
        row.img=mediaPath(doc.img);
        row.body=body(dict(s.description).value??s.description);
        if (cross) {
          row.foreignItem=true;
          notes.push("异系统物品：仅保留图文，不启用规则");
          break;
        }
        row.item=itemData(doc,notes);
        const ref=dict(doc._stats).compendiumSource??dict(dict(doc.flags).core).sourceId;
        if (validReference(ref)) links.push(ref);
        if (doc.type==="attack") {
          for (const a of [s,...list(s.actions)].slice(0,20)) {
            const parts=dict(a.damage).parts;
            const dice=Array.isArray(parts)?parts.map(p=>Array.isArray(p)?p[0]:dict(p).formula).filter(x=>
              typeof x==="string" && /^[\d dD+*/().@a-z_-]{1,128}$/i.test(x)):[];
            const bonus=string(a.attackBonus);
            if (dice.length || int(a.attackBonus)!==null) notes.push(`攻击项加值 ${int(bonus||a.attackBonus)??"?"}，伤害 ${dice.join(", ")||"?"}（非总值，手裁）`.slice(0,500));
          }
        }
        break;
      }
      case "Scene":
        row.img=mediaPath(dict(doc.background).src??doc.img);
        row.scene=sceneData(doc,notes,mediaPath,undefined,source.generation);
        for (const key of ["lights","tiles","walls","drawings","notes","regions"]) for (const node of list(doc[key])) inventory(node);
        for (const token of list(doc.tokens)) project("Token",token,pack,row,doc);
        break;
      case "Token": {
        const key=doc.actorId?id(doc.actorId):null,actor=key?actors.get(key):undefined;
        const linked=doc.actorLink===true,change=dict(doc.delta??doc.actorDelta??doc.actorData);
        row.img=mediaPath(dict(doc.texture).src??doc.img);
        const x=number(doc.x),y=number(doc.y);
        if (x===null || y===null) throw new Error("Token position missing");
        row.token={actor:key?`Actor.${key}`:null,linked:!cross && linked,hidden:doc.hidden===true,x,y,
          ...tokenPlacement(doc,scene??{},notes),
          texture:texture(doc.texture),width:number(doc.width)??1,height:number(doc.height)??1,elevation:number(doc.elevation)??0,
          disposition:int(doc.disposition,-2,1)??0,changed:cross?[]:Object.keys(system(change)).map(k=>k.slice(0,512))};
        if (cross && !actor) {
          const missing=row.token.actor??`Actor.orphan.${uuid}`;
          row.token.actor=missing;
          if (!orphaned.has(missing)) {
            orphaned.add(missing);
            push({uuid:missing,kind:"Actor",group:"actors",name:row.name,img:row.img,links:[],
              notes:["原型缺失，按场景棋子生成参考卡"],foreign:{system:source.sourceSystem,size:"",level:"",cr:"",
                summary:"",prototype:prototypeVisual(doc,mediaPath)}});
          }
        }
        if (row.token.actor) links.push(row.token.actor);
        const changed=Object.keys(system(change)).length || list(change.items).length;
        if (!actor) {
          if (!cross) notes.push("原型缺失，需在修复台关联，未猜测角色");
          if (!linked && (changed || list(change.effects).length)) notes.push("独立差异未恢复，人工关联后需核对");
        } else if (!linked && changed) {
          if (isSpecialActor(actor)) notes.push("战利品容器和危害的棋子不恢复独立角色差异");
          else {
            const merged=tokenActor(actor,cross?{system:system(change)}:change,notes);
            row.core=tokenCore(actor,merged,source.sourceSystem,notes);
            if (!cross) {
              row.token.hpFields=tokenHealthFields(change);
              row.token.overrides=actorOverrides(system(change));
              row.actor=actorData(merged,notes,{base:actor,change});
            }
          }
        }
        if (!linked && list(change.effects).length) notes.push("独立效果需手工核对");
        if (!linked && (cross && list(change.items).length || Object.keys(dict(change.flags)).length))
          notes.push("独立物品或模块设置不作为核心差异导入，需手工核对");
        break;
      }
      case "JournalEntry": {
        const pages=list(doc.pages);
        if (!pages.length && (doc.content || doc.img)) pages.push({_id:"LegacyPage000001",name:doc.name,content:doc.content,src:doc.img});
        row.pages=pages.map(p=>{
          inventory(p);
          return {uuid:qualified("JournalEntryPage",p._id,uuid),name:title(p.name),formatted:true,
            text:body(dict(p.text).content??p.content,true),img:mediaPath(p.src||dict(p.image).src||p.img)};
        });
        break;
      }
      case "RollTable":
        row.body=string(doc.formula);
        row.results=list(doc.results).map((result,i)=>{
          const col=string(result.documentCollection??result.collection),key=string(result.documentId??result.resultId);
          const textOnly=textResult(result.type);
          let ref=textOnly?"":string(result.documentUuid);
          if (!textOnly && !Object.hasOwn(result,"documentUuid") && col && key) {
            if (col.includes(".")) {
              const prefix=col.startsWith("Compendium.")?col:`Compendium.${col}`;
              const type=prefix==="Compendium.pf1.spells"?"Item":source.catalog.find(p=>p.uuid===prefix)?.type;
              if (type) ref=`${prefix}.${type}.${key}`;
              else notes.push("表项指向未知外部合集，仅保留说明");
            } else if (Object.hasOwn(group,col)) ref=`${col}.${key}`;
            else notes.push("旧表项文档类型待核对");
          }
          if (ref && !validReference(ref)) notes.push("旧表项引用无效，需核对");
          const range=Array.isArray(result.range)?result.range:[],low=int(range[0])??i+1;
          if (validReference(ref)) links.push(ref);
          const description=body(result.description??result.text);
          return {name:string(result.name)||description,description,low,high:Math.max(low,int(range[1])??low),
            weight:int(result.weight,1,1000000)??1,ref:validReference(ref)?ref:undefined};
        });
        break;
      case "Playlist":
        row.sounds=list(doc.sounds).map(sound=>({name:title(sound.name),path:mediaPath(sound.path)??"",
          volume:Math.min(1,Math.max(0,number(sound.volume)??.5)),repeat:sound.repeat===true}));
        break;
    }
    push(row);
  }
  for (const {kind,doc,pack} of source.sources) if (kind!=="Adventure") project(kind,doc,pack);
  for (const key of modules.keys()) push({kind:"Module",group:"archive",uuid:`Module.${id(key)}`,name:key,links:[],notes:["仅登记依赖，不执行或安装"]});
  const {media:manifestMedia,content}=await media.collect(include);
  const header:Omit<Manifest,"count"|"recordsHash">={format:"pf1-reborn",version:1,system:source.sourceSystem,
    sourceSystem:source.sourceSystem,importMode:cross?"cross-system-adventure":"pf1-native",
    world:source.module?`module.${source.world}`:source.world,sourceFormat:source.sourceFormat,core:source.core,
    systemVersion:source.systemVersion,exporter:offlineExporter,created:new Date().toISOString(),
    groups:groups.filter(g=>rows.some(r=>r.group===g)),modules:[...modules].map(([id,version])=>({id,version})),
    media:manifestMedia,whispers:false};
  const categories=mediaCategories(rows);
  const priority=(path:string)=>["actors","tokens"].includes(categories.get(path)??"")?0:1;
  manifestMedia.sort((a,b)=>priority(a.path)-priority(b.path));
  return {header,rows,content};
}

export async function convertVolumes(...args:Parameters<typeof projectSource>) {
  const {header,rows,content}=await projectSource(...args);
  return planBundle(header,rows,async key=>content[key]);
}

export async function convertSource(...args:Parameters<typeof projectSource>) {
  const plan=await convertVolumes(...args);
  if (plan.count!==1) throw new NeedsCli();
  for await (const part of plan.parts()) return part;
  throw new Error("Missing transfer ZIP");
}

export async function readImport(bytes:Uint8Array) {
  const kind=sourceZipKind(bytes);
  if (kind==="leveldb") throw new NeedsCli();
  if (kind==="transfer") return readZip(bytes);
  const {header,rows,content}=await projectSource(await decodeSourceZip(bytes),true);
  return readTransferFiles({...await transferFiles(header,rows),...content});
}
