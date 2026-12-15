import samples from "../samples.json";
import races from "./races.json";
import classes from "./classes.json";
import traits from "./traits.json";
import branches from "./skills.json";
import first from "./feats-a.json";
import second from "./feats-b.json";
import { allowances } from "./pools";

export const contentSource={
  ...samples,
  entries:[...races,...classes.map(row=>({...row,...allowances(row.key)})),...samples.entries,
    ...traits,...branches,...first,...second]
};
