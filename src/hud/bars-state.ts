import { z } from "zod";

export const barLimit=12, rowLimit=8, columnLimit=12, coordinateLimit=100_000;
export const barScales=[.75,.9,1,1.15,1.3,1.5] as const;
const integer=(min:number,max:number)=>z.int().min(min).max(max);
const worldKey=z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const docId="[A-Za-z0-9]{16}";
const actorPath=`(?:Actor\\.${docId}|Scene\\.${docId}\\.Token\\.${docId}\\.Actor\\.${docId})`;
const itemPath=`(?:${actorPath}\\.)?Item\\.${docId}`;
const packPath="Compendium\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+";
const actorUuid=z.string().regex(new RegExp(`^${actorPath}$`)).max(180);
const itemUuid=z.string().regex(new RegExp(`^(?:${itemPath}|${packPath}\\.Item\\.${docId})$`)).max(220);
const macroUuid=z.string().regex(new RegExp(`^(?:Macro\\.${docId}|${packPath}\\.Macro\\.${docId})$`)).max(220);
const meta=z.array(z.enum(["extend","empower","maximize","quicken"])).min(1).max(4)
  .refine(list=>new Set(list).size===list.length);
const reference=z.discriminatedUnion("kind",[
  z.strictObject({kind:z.literal("check"),actor:actorUuid,key:z.string().min(1).max(200).regex(/^[^<>\p{C}]+$/u)}),
  z.strictObject({kind:z.literal("attack"),actor:actorUuid,scheme:z.string().regex(/^(?:[A-Za-z0-9]{16})?$/),full:z.boolean()}),
  z.strictObject({kind:z.literal("spell"),actor:actorUuid,circle:z.string().regex(/^(?:bard|cleric|druid|paladin|ranger|sorcerer|wizard)-[0-9]$/),
    spell:z.string().regex(/^[a-z0-9][a-z0-9_-]{0,159}$/),meta:meta.optional(),item:itemUuid.optional()}),
  z.strictObject({kind:z.literal("ability"),uuid:itemUuid}),
  z.strictObject({kind:z.literal("device"),uuid:itemUuid}),
  z.strictObject({kind:z.literal("item"),uuid:itemUuid}),
  z.strictObject({kind:z.literal("macro"),uuid:macroUuid})
]);
export type BarReference=z.infer<typeof reference>;
const slot=z.strictObject({row:integer(0,rowLimit-1),column:integer(0,columnLimit-1),
  world:worldKey,user:worldKey,ref:reference});
export type BarSlot=z.infer<typeof slot>;
const layout=z.strictObject({id:integer(1,barLimit),enabled:z.boolean(),locked:z.boolean(),
  x:integer(0,coordinateLimit),y:integer(0,coordinateLimit),rows:integer(1,rowLimit),columns:integer(1,columnLimit),
  scale:z.literal(barScales)});
const bar=layout.extend({slots:z.array(slot).max(rowLimit*columnLimit)
  .refine(list=>new Set(list.map(s=>`${s.row}:${s.column}`)).size===list.length).optional()});
export type ActionBar=z.infer<typeof bar>;
const unique=(state:{bars:{id:number}[]})=>new Set(state.bars.map(b=>b.id)).size===state.bars.length;
const portableSchema=z.strictObject({version:z.literal(1),locked:z.boolean(),bars:z.array(layout).max(barLimit)}).refine(unique);
const stateSchema=z.strictObject({version:z.literal(1),locked:z.boolean(),bars:z.array(bar).max(barLimit)}).refine(unique);
export type BarsState=z.infer<typeof stateSchema>;

export const newBar=(id:number):ActionBar=>({id,enabled:true,locked:false,
  x:76+(id-1)*18,y:80+(id-1)*26,rows:1,columns:6,scale:1});
export const defaultBars=():BarsState=>({version:1,locked:false,bars:[newBar(1)]});

export function readBars(value:unknown):BarsState {
  const parsed=stateSchema.safeParse(value);
  return parsed.success?parsed.data:defaultBars();
}

export function validBars(value:unknown,local:boolean):boolean {
  return (local?stateSchema:portableSchema).safeParse(value).success;
}

export function portableBars(value:unknown):object {
  const {version,locked,bars}=readBars(value);
  return {version,locked,bars:bars.map(({id,enabled,locked,x,y,rows,columns,scale})=>({id,enabled,locked,x,y,rows,columns,scale}))};
}

export const pinDragType="PF1RebornBarShortcut";
const nativeDrag=z.discriminatedUnion("type",[
  z.object({type:z.literal("Item"),uuid:itemUuid}),
  z.object({type:z.literal("Macro"),uuid:macroUuid}),
  z.strictObject({type:z.literal(pinDragType),world:worldKey,user:worldKey,ref:reference})
]);

export function decodeBarDrag(raw:string,world:string,user:string):BarReference|undefined {
  if (!raw || raw.length>4096) return;
  try {
    const parsed=nativeDrag.safeParse(JSON.parse(raw));
    if (!parsed.success) return;
    const data=parsed.data;
    if (data.type==="Item") return {kind:"item",uuid:data.uuid};
    if (data.type==="Macro") return {kind:"macro",uuid:data.uuid};
    if (data.world===world && data.user===user) return data.ref;
  } catch { /* Not a supported Foundry drag. */ }
}

export interface BarCell {id:number;row:number;column:number}
export const slotAt=(bar:ActionBar,cell:BarCell)=>bar.slots?.find(s=>s.row===cell.row && s.column===cell.column);
export const barAt=(state:BarsState,cell:BarCell)=>state.bars.find(b=>b.id===cell.id);
export const ownsSlot=(slot:BarSlot,world:string,user:string)=>slot.world===world && slot.user===user;
export function editableCell(state:BarsState,cell:BarCell) {
  const bar=barAt(state,cell);
  return !state.locked && bar?.enabled && !bar.locked &&
    cell.row>=0 && cell.column>=0 && cell.row<bar.rows && cell.column<bar.columns?bar:undefined;
}

export function putSlot(bar:ActionBar,cell:BarCell,value?:Omit<BarSlot,"row"|"column">) {
  const slots=(bar.slots??[]).filter(s=>s.row!==cell.row || s.column!==cell.column);
  if (value) slots.push({...value,row:cell.row,column:cell.column});
  if (slots.length) bar.slots=slots.sort((a,b)=>a.row-b.row || a.column-b.column);
  else delete bar.slots;
}

export function moveSlot(state:BarsState,from:BarCell,to:BarCell,expected:BarSlot,world:string,user:string):boolean {
  const source=editableCell(state,from),target=editableCell(state,to);
  if (!source || !target || from.id===to.id && from.row===to.row && from.column===to.column) return false;
  const a=slotAt(source,from),b=slotAt(target,to);
  if (!a || !ownsSlot(a,world,user) || JSON.stringify(a)!==JSON.stringify(expected)) return false;
  putSlot(source,from,b && ownsSlot(b,world,user)?b:undefined);
  putSlot(target,to,a);
  return true;
}
