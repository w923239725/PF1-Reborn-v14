import { z } from "zod";
import { formData } from "../forms/contract";
import { arraySchema } from "../defense/model";
import { affliction } from "../depth/rules";
import { sizes } from "../rules/size";
import { energyTypes } from "../rules/mitigation";
import type { Bond } from "../character/rules";

const id=z.string().regex(/^[a-zA-Z0-9]{16}$/);
const dc=z.int().min(1).max(99);
export const hazardSchema=z.strictObject({
  cr:z.number().min(0).max(100),perception:dc,disable:dc,
  trigger:z.enum(["entry","manual"]),reset:z.enum(["none","manual","auto"]),
  disabled:z.boolean(),attack:z.int().min(-100).max(100).nullable(),touch:z.boolean(),
  save:z.enum(["none","fort","ref","will"]),dc,half:z.boolean(),
  count:z.int().min(0).max(40),faces:z.int().min(2).max(100),flat:z.int().min(0).max(10000),
  damage:z.enum(["physical","untyped","force",...energyTypes]),
  spell:z.string().max(90).regex(/^[a-z0-9-]*$/),cl:z.int().min(1).max(20),sr:z.boolean(),
  region:z.strictObject({scene:id,id}).nullable()
});
export type Hazard=z.infer<typeof hazardSchema>;
export const emptyHazard:Hazard={cr:1,perception:20,disable:20,trigger:"manual",reset:"manual",disabled:false,
  attack:null,touch:false,save:"ref",dc:15,half:false,count:1,faces:6,flat:0,damage:"physical",spell:"",cl:1,sr:false,region:null};

export const masterSchema=z.strictObject({
  master:id,kind:z.enum(["companion","familiar","mount","eidolon"]),offset:z.int().min(-20).max(20),
  growth:z.literal([4,7]),evolutionPoints:z.int().min(0).max(100),
  rank:z.int().min(0).max(20),suspended:z.boolean(),halfHP:z.int().min(1).max(1000000),
  paused:z.strictObject({rank:z.int().min(1).max(20),growth:z.literal([4,7])}).optional(),
  ranks:z.custom<Record<string,number>>(v=>!!v && typeof v==="object" && !Array.isArray(v) &&
    Object.keys(v).every(k=>!(k in Object.prototype))).pipe(
      z.record(z.string().regex(/^[\p{L}\p{N}_-]+(?::[^.<>[\]@\p{C}]+)?$/u).max(128),z.int().min(0).max(20)))
});
export type MasterLink=z.infer<typeof masterSchema>;
export type Pet={rank:number;growth:4|7;suspended?:boolean};
export function animal(s:{masterLink?:MasterLink|null;bond?:Bond|null}):Pet|undefined {
  const link=s.masterLink;
  if (link) {
    if (link.kind!=="companion") return;
    if (link.suspended) return link.paused && {...link.paused,suspended:true};
    return link.rank>0?link:undefined;
  }
  if (s.bond) return {...s.bond,growth:7};
}
export const art=z.string().max(2048).regex(/^(?!\/|.*(?:\.\.|:|\\|[<>\p{C}]))[^?#]+\.(?:png|webp|gif|jpg|jpeg|svg|avif)$/iu);
export const formSchema=z.strictObject({
  size:z.enum(sizes),portrait:art.optional(),texture:art.optional(),
  name:z.string().trim().max(80),source:z.string().max(128),
  mechanics:formData.optional(),issuer:z.string().regex(/^[a-zA-Z0-9]{16}$/).optional()
});
export type ActivePolymorph=z.infer<typeof formSchema>;

// No live links, approval flags, execution history or scripts in imported records.
export const coreImportSchema=z.strictObject({
  kind:z.enum(["hazard","loot"]).optional(),
  hazard:hazardSchema.omit({region:true}).partial().optional(),
  defenseArray:arraySchema.optional(),sr:z.int().min(0).max(100).optional(),
  negativeLevels:z.strictObject({temp:z.int().min(0).max(999),permanent:z.int().min(0).max(999)}).optional(),
  afflictions:z.array(affliction).max(32).optional()
});
export type CoreImport=z.infer<typeof coreImportSchema>;
