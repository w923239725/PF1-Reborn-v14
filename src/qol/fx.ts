import { z } from "zod";

export const fxStyles=["none","slash","thrust","arrow","beam","burst","aura"] as const;
export const fxColors=["gold","crimson","azure","emerald","violet","frost","flame"] as const;
export const fxPreset=z.strictObject({
  style:z.enum(fxStyles),color:z.enum(fxColors),
  asset:z.string().max(128).regex(/^jb2a(?:\.[a-z0-9_-]+)+$/i)
    .refine(v=>v.split(".").every(k=>!(k in Object.prototype))).optional()
});
export type FxPreset=z.infer<typeof fxPreset>;
export const spellFx=z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,95}$/).refine(k=>!(k in Object.prototype)),fxPreset);
