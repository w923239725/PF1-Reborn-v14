import samples from "./samples.json";
import races from "./crb1/races.json";
import classes from "./crb1/classes.json";
import traits from "./crb1/traits.json";
import branches from "./crb1/skills.json";
import first from "./crb1/feats-a.json";
import second from "./crb1/feats-b.json";
import { allowances } from "./crb1/pools";
import weapons from "./crb2/weapons.json";
import armor from "./crb2/armor.json";
import supplies from "./crb2/supplies.json";
import magic from "./crb2/magic.json";

export const contentSource={
  ...samples,
  entries:[...races,...classes.map(row=>({...row,...allowances(row.key)})),...samples.entries,
    ...traits,...branches,...first,...second,...weapons,...armor,...supplies,...magic]
};
