import type { RecordData, Uses } from "./statblock";

type Summon=Uses["summonMonster"][number];
type Element="air"|"earth"|"fire"|"cold"|"water";
type Mephit={
  subtype:Element;healing:string;faces:4|8;damage:"fire"|"cold"|"acid"|"bludgeoning"|"slashing";
  fly?:number;swim?:number;hour?:string;day?:string;dc?:number;power?:string;
};

// AoN Bestiary: the five d4 breaths also sicken living targets on a failed save.
const mephits:Record<string,Mephit>={
  air:{subtype:"air",healing:"wind",faces:8,damage:"slashing",fly:60,hour:"blur",day:"gust-of-wind",dc:14},
  dust:{subtype:"air",healing:"dust",faces:4,damage:"slashing",fly:50,hour:"blur",day:"wind-wall"},
  earth:{subtype:"earth",healing:"underground",faces:8,damage:"bludgeoning",day:"soften-earth-and-stone",power:"change-size"},
  fire:{subtype:"fire",healing:"fire",faces:8,damage:"fire",hour:"scorching-ray",day:"heat-metal",dc:14},
  ice:{subtype:"cold",healing:"freezing",faces:4,damage:"cold",hour:"magic-missile",day:"chill-metal",dc:14},
  magma:{subtype:"fire",healing:"lava",faces:8,damage:"fire",day:"pyrotechnics",dc:14,power:"magma-form"},
  ooze:{subtype:"water",healing:"wet-or-muddy",faces:4,damage:"acid",swim:30,hour:"acid-arrow",day:"stinking-cloud",dc:15},
  salt:{subtype:"earth",healing:"arid",faces:4,damage:"slashing",hour:"glitterdust",power:"dehydrate"},
  steam:{subtype:"fire",healing:"boiling-water-or-steam",faces:4,damage:"fire",hour:"blur",power:"boiling-rain"},
  water:{subtype:"water",healing:"underwater",faces:8,damage:"acid",swim:30,hour:"acid-arrow",day:"stinking-cloud",dc:15}
};
export type Variant={
  key:string;label:string;
  breath?:{faces:number;damage:string;dc:number;cone:number;cooldown:number;sickened:number};
  healing?:{amount:number;condition:string};
  power?:{id:string;period:"hour"|"day";uses:number;detail:string};
  poison?:{dc:number;rounds:number;faces:number};
  arrows?:{pool:number;dc:number;minutes:number;damage:number};
};

export function adjustedVariant(v:Variant,augment:boolean):Variant {
  if (!augment) return v;
  return {...v,
    ...(v.breath && {breath:{...v.breath,dc:v.breath.dc+2}}),
    ...(v.poison && {poison:{...v.poison,dc:v.poison.dc+2}})};
}

export function variantFor(base:RecordData,use:Summon) {
  const key=use.variant;
  if (!use.requiresVariant) {
    if (base.name==="Mephit" || base.name==="Pixie" || base.name==="Giant Ant" && key!=="soldier")
      throw Error("Missing required summon variant");
    return {record:base,variant:undefined};
  }
  if (!key) throw Error("Missing summon variant key");
  const r=structuredClone(base);
  const variant:Variant={key,label:key};
  if (r.name==="Giant Ant" && (key==="worker" || key==="drone")) {
    const [bite,sting]=r.attacks[0].actions;
    if (key==="worker") {
      r.cr=1;
      r.attacks[0].actions=[bite];
      bite.effects=[];bite.damage[0].flat=3;
      r.special=[];delete r.maneuvers.grapple;
    } else {
      // Advanced rebuild: +4 to non-absent abilities, +2 natural armor.
      r.cr=3;r.hp+=2*r.hd;r.initiative+=2;
      r.ac+=4;r.touch+=2;r.flat+=2;
      r.saves.fort+=2;r.saves.ref+=2;r.saves.will+=2;
      r.abilities={str:18,dex:14,con:21,int:null,wis:17,cha:15};
      r.cmb+=2;r.cmd+=4;r.maneuvers={grapple:9,tripDefense:25};
      for (const a of [bite,sting]) {a.hits[0]+=2;a.damage[0].flat+=2;}
      for (const skill of r.skills) skill.bonus+=2;
      Object.assign(r.speed,{fly:30,maneuverability:"average"});
      variant.poison={dc:16,rounds:4,faces:2};
    }
  } else if (r.name==="Mephit" && Object.hasOwn(mephits,key)) {
    const m=mephits[key];
    r.subtypes=[m.subtype,"extraplanar"];
    if (m.fly) {
      Object.assign(r.speed,{fly:m.fly,maneuverability:"perfect"});
      for (const skill of r.skills) if (skill.ref==="skill-fly") skill.bonus+=8;
    }
    if (m.swim) {
      r.speed.swim=m.swim;
      r.skills.push({ref:"skill-swim",bonus:9});
    }
    if (m.subtype==="fire" || m.subtype==="cold") {
      r.defenseArray.energy=(["fire","cold"] as const).map(type=>({type,resistance:0,
        immune:type===m.subtype,vulnerable:type!==m.subtype}));
      r.immunities.push(m.subtype);
    }
    variant.healing={amount:2,condition:m.healing};
    variant.breath={faces:m.faces,damage:m.damage,dc:13,cone:15,cooldown:4,sickened:m.faces===4?3:0};
    if (m.hour) r.spellLike.push({ref:m.hour,frequency:"hour",uses:1,cl:6,...(m.hour==="glitterdust" && {dc:14})});
    if (m.day) r.spellLike.push({ref:m.day,frequency:"day",uses:1,cl:6,...(m.dc && {dc:m.dc})});
    if (m.power) {
      const detail={
        "change-size":"Self only, Small to Medium, spell level 2",
        "magma-form":"10 min, speed 10 ft, DR 20/magic, no attacks, contact 1d6 fire",
        dehydrate:"CL 6, level 2, 20 ft radius, living targets 2d8, Fort 14 half, plant/aquatic saves -2",
        "boiling-rain":"CL 6, level 2, 20 ft square, living targets 2d6 fire, Fort 14 half"
      }[m.power];
      if (!detail) throw Error("Unknown mephit ability");
      variant.power={id:m.power,uses:1,period:key==="magma"?"hour":"day",detail};
    }
  } else if (r.name==="Pixie" && key==="irresistible-dance+sleep-arrows") {
    variant.label="dance and sleep arrows";
    r.spellLike.push({ref:"irresistible-dance",frequency:"day",uses:1,cl:8,dc:21});
    variant.arrows={pool:r.abilities.cha,dc:15,minutes:5,damage:0};
  } else throw Error("Unsupported required summon variant");
  r.speeds=Object.fromEntries(Object.entries(r.speed).filter(([k])=>["fly","swim","climb","burrow"].includes(k)));
  return {record:r,variant};
}
