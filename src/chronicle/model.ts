import { z } from "zod";

export const channels=["battle","travel","time","loot","trade","craft","gm","ic"] as const;
export type Channel=typeof channels[number];
export type Options=Record<Channel|"chronicle",boolean>;
export const outcomes=["crit_success","success","failure","crit_failure"] as const;
export type Outcome=typeof outcomes[number];
export const row=z.strictObject({
  id:z.string().min(1).max(32),at:z.int().nonnegative(),time:z.number().finite(),
  kind:z.enum([...channels,"chapter","note"]),secret:z.boolean(),text:z.string().min(1),
  ref:z.string().optional(),fight:z.string().optional(),place:z.string().optional(),
  who:z.string().optional(),target:z.string().optional(),outcome:z.enum(outcomes).optional()
});
export type Row=z.infer<typeof row>;
export type Draft=Omit<Row,"id"|"at"|"time">;
export type Filter={from?:number;to?:number;since?:number;until?:number;chapters?:string[]};
export type Format="md"|"txt"|"json"|"csv";
export type View={gm:boolean;brief:boolean;zh:boolean};
