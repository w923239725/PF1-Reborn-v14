import icons from "../src/content/icons.json" with {type:"json"};

const magic = [
  [/fire|flam|burn|heat|scorch|pyro|meteor|incendiary/, "fire"],
  [/water|frost|ice\b|cold|snow|freeze|freezing|sleet|chill|hydraulic|tidal/, "water"],
  [/lightning|electric|shocking|spark/, "bolt"], [/acid|corros/, "acid"],
  [/earth|stone|rock|pit\b|mud\b|sand|metal/, "earth"], [/cloud|fog|air\b|wind|storm|gas|mist/, "air"],
  [/sound|sonic|shout|silence|song|scream|whisper|voice|thunder/, "sound"],
  [/cure|heal|restor|raise dead|resur|regener|life|reincarn|remove |neutralize|breath of/, "heal"],
  [/death|dead|undead|grave|inflict|harm|drain|soul|ghoul|vampir|fear|blight/, "death"],
  [/poison|venom|toxi/, "poison"], [/shield|armor|resist|protect|ward|barrier|defen|wall |sanctuary/, "defense"],
  [/dark|shadow|evil|curse|doom|demon|unholy/, "dark"], [/holy|bless|sacred|divine|prayer|faith|consecr|good\b/, "holy"],
  [/light|glitter|sun|dazz|ray\b|prism|flare|color/, "light"],
  [/hold|bind|lock|paraly|stun|trap|chain|web\b/, "bind"],
  [/charm|mind|confus|sleep|hypno|command|suggest|dominat|illusion|dream|image|emotion|phantas/, "charm"],
  [/see|sight|detect|eye|vision|invis|scry|locate|read |find |know|reveal|discern|perce/, "sight"],
  [/time|haste|slow|speed|delay|moment|instant/, "time"], [/summon|portal|teleport|fly|gate|travel|step|jump|dimension|levitat|plane /, "travel"],
  [/animal|beast|wolf|bear|cat|eagle|dragon|shape|morph|form\b|monster|mount/, "animal"],
  [/plant|tree|wood|vine|thorn|root|entangle|nature|bark|growth/, "nature"], [/enlarge|reduce|size|strength|bull/, "growth"],
  [/arrow|missile|bolt|projectile/, "target"], [/weapon|blade|sword|strike|fist/, "strike"]
];
const gear = [
  [/shield|buckler/, "shield"], [/spiked armor/, "armor"], [/net\b|bolas/, "bind"], [/urgrosh/, "axe"],
  [/curve blade/, "sword"], [/\bsai\b|siangham/, "dagger"], [/blowgun/, "target"],
  [/arrow|bolts|quiver|ammunition/, "ammo"], [/crossbow/, "crossbow"], [/bow\b/, "bow"], [/sling/, "sling"],
  [/greatsword|bastard/, "greatsword"], [/sword|rapier|falchion|falcata|kukri|scimitar/, "sword"],
  [/axe|pick\b/, "axe"], [/hammer|maul/, "hammer"], [/mace|flail|morningstar/, "mace"],
  [/sickle|scythe|kama/, "sickle"], [/club|sap\b|nunchaku/, "club"], [/staff/, "staff"],
  [/whip|chain\b/, "whip"], [/dagger|knife|starknife|shuriken|dart/, "dagger"], [/gauntlet|unarmed|punch/, "fist"],
  [/boots|shoe/, "boots"], [/belt/, "belt"], [/glove/, "gloves"], [/cloak|cape|robe/, "cloak"],
  [/bracer/, "bracer"], [/amulet|necklace|periapt|medallion/, "amulet"], [/headband|helm|hat\b/, "head"],
  [/\bring\b/, "ring"], [/rod\b|wand/, "wand"], [/scroll/, "scroll"], [/book/, "class"],
  [/bomb|firework|grenade/, "bomb"], [/acid|flask|potion|oil\b|bottle|water|antitoxin|elixir|vial|alchemist/, "bottle"],
  [/lamp|torch|lantern/, "lamp"], [/bag|pack|sack/, "gear"], [/tool|hammer|smith/, "craft"],
  [/grease|syrup|antiplague|solvent|bloodblock|liquid/, "bottle"], [/goggles|periscope/, "sight"]
];
const talents = [
  [/cavalier|mounted|rider|horse/, "knight"], [/alchem|potion/, "alchemist"], [/bard|music|perform|song/, "bard"],
  [/cleric|paladin|oracle|inquisitor|domain|channel|divine|faith/, "cleric"],
  [/ranger|archer|arrow|bow/, "archer"], [/fighter|warrior|combat|armor|shield/, "warrior"],
  [/barbarian|rage|attack|weapon|strike|cleave|critical|maneuver/, "strike"], [/monk|ki\b|meditat/, "monk"],
  [/rogue|sneak|stealth|thief|trap/, "rogue"], [/druid|animal|wild/, "animal"],
  [/craft|forge|profession/, "craft"], [/skill|persua|diplom|bluff/, "skill"], [/perception|sense|alert/, "sight"],
  [/dodge|reflex|mobility|run\b|step|speed|jump|acrobat|climb|fly|swim/, "move"],
  [/shot|aim|point.blank|focus/, "target"], [/knowledge|learn|study|linguist|lore/, "class"],
  [/magic|spell|arcane|cast|metamagic|witch|wizard|sorcer|bloodline/, "spell"]
];

export function contentIcon({type,name,subtype}) {
  const rules = type==="gear" ? gear : type==="spell" || type==="buff" ? magic : talents;
  const match = rules.find(([test])=>test.test(name.toLowerCase()));
  const key = type==="gear" && (subtype==="armor" || subtype==="shield") ? subtype :
    match?.[1] ?? (subtype==="weapon" ? "spear" : subtype==="magic" ? "magic" : type);
  if (!Object.hasOwn(icons,key)) throw Error(`Missing icon: ${type} ${name}`);
  return icons[key];
}
