import { hudItem } from "./turn";
import { barActor, barSpellPins, pinnedTile, type BarTile } from "./actions";
import { itemView } from "../content/view";
import { deviceOnly, technique } from "../rules/technique";
import type { BarReference } from "./bars-state";

type Item=foundry.documents.Item & {documentName:"Item"};
type Macro={documentName:"Macro";uuid:string;id:string;name:string;img:string;visible:boolean;
  canExecute:boolean;execute():unknown};
type ShortcutDocument=Item|Macro;
type Result={ref:BarReference;tile:BarTile};

function directory(uuid:string) {
  const parts=uuid.split("."),id=parts.at(-1)!;
  if (parts[0]==="Compendium") {
    const name=parts[3],pack=game.packs.get(`${parts[1]}.${parts[2]}`);
    const allowed=()=>!!pack && game.packs.get(pack.collection)===pack &&
      pack.documentName===name && pack.visible && pack.testUserPermission(game.user,"OBSERVER");
    if (!allowed()) return;
    const utils=foundry.utils as typeof foundry.utils & {fromUuid(uuid:string):Promise<ShortcutDocument|undefined>};
    return {get:()=>utils.fromUuid(uuid),live:(doc:ShortcutDocument)=>allowed() && (!pack?.index || pack.index.has(doc.id))};
  }
  if (parts[0]==="Macro") {
    const macros=(game as typeof game & {macros?:{get(id:string):Macro|undefined}}).macros;
    return {get:()=>macros?.get(id),live:(doc:ShortcutDocument)=>macros?.get(id)===doc};
  }
  if (parts[0]==="Item") {
    const items=game.items as typeof game.items & {get(id:string):Item|undefined};
    return {get:()=>items.get(id),live:(doc:ShortcutDocument)=>items.get(id)===doc};
  }
  const actorUuid=parts.slice(0,-2).join("."),actor=barActor(actorUuid);
  if (!actor) return;
  return {get:()=>actor.items.get(id) as Item|undefined,live:(doc:ShortcutDocument)=>doc.documentName==="Item" &&
    barActor(actorUuid)===actor && doc.parent===actor && actor.items.get(id)===doc};
}

async function lookup(uuid:string,name:"Item"|"Macro") {
  const source=directory(uuid);
  if (!source) return;
  const doc=await source.get();
  if (!doc || doc.documentName!==name || doc.uuid!==uuid) return;
  const live=()=>source.live(doc) && doc.visible;
  if (live()) return {doc,live};
}

function forActor(ref:Extract<BarReference,{kind:"attack"|"spell"|"check"}>,item?:Item) {
  const actor=barActor(ref.actor);
  if (!actor || item && (item.parent!==actor || actor.items.get(item.id)!==item ||
      !hudItem(item) || ref.kind!=="spell" || item.type!=="spell" || item.system.contentId!==ref.spell)) return;
  return pinnedTile(ref,actor,item);
}

function checked(run:BarTile["run"],verify:()=>boolean):BarTile["run"] {
  if (run) return async()=>{if (verify()) return run();};
}

// Only normalize a native Item at drop time. A stored slot never changes kind or binds by name.
export async function resolveBarReference(ref:BarReference,nativeItem=false):Promise<Result|undefined> {
  if (ref.kind==="attack" || ref.kind==="check" || ref.kind==="spell" && !ref.item) {
    const tile=forActor(ref);
    if (tile) return {ref,tile};
    return;
  }
  const uuid=ref.kind==="spell"?ref.item!:ref.uuid;
  const found=await lookup(uuid,ref.kind==="macro"?"Macro":"Item");
  if (!found) return;
  const {doc,live}=found;
  if (doc.documentName==="Macro") {
    if (ref.kind!=="macro" || !doc.canExecute || typeof doc.execute!=="function") return;
    return {ref,tile:{name:doc.name,icon:"macro",img:doc.img,hint:doc.name,
      run:checked(async()=>doc.execute(),()=>live() && doc.canExecute===true)}};
  }
  const readable=()=>live() && doc.system.identified!==false && hudItem(doc);
  if (!readable()) return;
  const actor=doc.parent;
  if (nativeItem && ref.kind==="item" && actor) {
    if (doc.type==="spell" && doc.system.contentId) {
      const options=barSpellPins(actor,doc.system.contentId);
      if (options.length!==1) return; // The sheet picker can bind an exact spellbook instead.
      ref={...options[0].ref,item:doc.uuid};
    } else if (deviceOnly(doc)) ref={kind:"device",uuid};
    else if (technique.safeParse(doc.system.technique).success) ref={kind:"ability",uuid};
  }
  const tile=ref.kind==="spell"?forActor(ref,doc):
    ref.kind==="ability" || ref.kind==="device"?actor && pinnedTile(ref,actor,doc):
    ref.kind==="item"?{name:itemView(doc).name,icon:"items",img:doc.img,hint:itemView(doc).description,
      run:()=>doc.sheet.render({force:true})}:undefined;
  if (tile) {
    const pinned=ref;
    return {ref,tile:{...tile,run:checked(tile.run,()=>readable() &&
      (pinned.kind!=="spell" || doc.type==="spell" && doc.system.contentId===pinned.spell))}};
  }
}
