// Declarative daily allowances. No pool grants a spell, a class level or an unselected power.
type Unit="round"|"use"|"point"|"foot"|"minute";
type Formula={
  ability?:"con"|"cha"|"wis"|"int";base?:number;growth?:number;divisor?:number;offset?:number;
  unlimitedAt?:number;end?:number;stepAt?:number;oncePerRound?:boolean;otherLevels?:boolean;
  feature?:string;source?:string;
};
function pool(id:string,en:string,cn:string,start=1,unit:Unit="use",formula:Formula={}) {
  return {id,en,cn,start,unit,base:1,growth:0,divisor:1,offset:0,...formula};
}
type Allowance=ReturnType<typeof pool>;
const every=(start:number,interval:number)=>({growth:1,divisor:interval,offset:start});
const perLevel={base:0,growth:1};
const charisma={base:3,ability:"cha"} as const;
const talent="https://aonprd.com/RogueTalents.aspx";
const fixed={
  barbarian:[pool("rage","Rage","狂暴",1,"round",{base:4,ability:"con",growth:2,offset:1})],
  bard:[pool("performance","Bardic performance","吟游表演",1,"round",{base:4,ability:"cha",growth:2,offset:1}),
    pool("lore-master","Lore master","博学",5,"use",every(5,6))],
  cleric:[pool("channel","Channel energy","引导能量",1,"use",charisma)],
  druid:[pool("wild-shape","Wild shape","自然变身",4,"use",{...every(4,2),unlimitedAt:20,feature:"wildShape"})],
  fighter:[],
  monk:[pool("ki","Ki","气池",4,"point",{...perLevel,ability:"wis",divisor:2}),
    pool("stunning-fist","Stunning fist","震慑拳",1,"use",{...perLevel,otherLevels:true,oncePerRound:true,
      source:"https://aonprd.com/FeatDisplay.aspx?ItemName=Stunning%20Fist"}),
    pool("quivering-palm","Quivering palm","渗透劲",15)],
  paladin:[pool("lay-on-hands","Lay on hands","圣疗",2,"use",{...perLevel,divisor:2,ability:"cha"}),
    pool("smite","Smite evil","制裁邪恶（至圣斩）",1,"use",every(1,3)),
    pool("divine-bond","Divine bond","神契",5,"use",every(5,4))],
  ranger:Array.from({length:5},(_,i)=>pool(`hunter-${i+1}`,`Master hunter · enemy type ${i+1}`,`狩猎大师 · 宿敌类别 ${i+1}`,20)),
  rogue:[pool("minor-magic","Minor magic","次级魔法",2,"use",{base:3,feature:"minorMagic",source:talent}),
    pool("major-magic","Major magic","高级魔法",2,"use",{base:2,feature:"majorMagic",source:talent}),
    pool("resiliency","Resiliency","韧性",2,"use",{feature:"resiliency",source:talent}),
    pool("defensive-roll","Defensive roll","防御翻滚",10,"use",{feature:"defensiveRoll",source:talent})],
  sorcerer:[],
  wizard:[pool("bonded-object","Bonded object","奥术联结物品",1,"use",{feature:"object"})]
};

function path(kind:"School"|"Bloodline"|"Domain",en:string,cn:string,pools:Allowance[]) {
  return {id:en.toLowerCase(),en,cn,source:`https://aonprd.com/${kind}Display.aspx?ItemName=${en}`,pools};
}
function school(en:string,cn:string,power:string,translated:string,...more:Allowance[]) {
  return path("School",en,cn,[pool(`school-${en.toLowerCase()}`,power,translated,1,"use",{base:3,ability:"int"}),...more]);
}
const schools=[
  school("Abjuration","防护","Protective ward","保护结界",pool("absorb","Energy absorption","能量吸取",6,"point",{base:0,growth:3})),
  school("Conjuration","咒法","Acid dart","酸蚀镖",pool("steps","Dimensional steps","次元步",8,"foot",{base:0,growth:30})),
  school("Divination","预言","Diviner's fortune","探知机运"),
  school("Enchantment","惑控","Dazing touch","晕眩之触",pool("despair","Aura of despair","绝望灵氲",8,"round",perLevel)),
  school("Evocation","塑能","Force missile","力场飞弹",pool("wall","Elemental wall","元素墙",8,"round",perLevel)),
  school("Illusion","幻术","Blinding ray","失明射线",pool("field","Invisibility field","隐形场",8,"round",perLevel)),
  school("Necromancy","死灵","Grave touch","墓穴之触",pool("undead","Power over undead","力胜于亡",1,"use",{base:3,ability:"int"}),
    pool("life-sight","Life sight","生命视野",8,"round",perLevel)),
  school("Transmutation","变化","Telekinetic fist","空间拳",pool("change-shape","Change shape","改变形态",8,"round",perLevel)),
  school("Universalist","普通","Hand of the apprentice","学徒之手",pool("mastery","Metamagic mastery","超魔熟稔",8,"use",every(8,2)))
];

function blood(en:string,cn:string,power:string,translated:string,...more:Allowance[]) {
  return path("Bloodline",en,cn,[pool(`blood-${en.toLowerCase()}`,power,translated,1,power==="Claws"?"round":"use",charisma),...more]);
}
const surge={...every(9,8),stepAt:20};
const bloodlines=[
  blood("Aberrant","异怪","Acidic ray","酸性射线"),
  blood("Abyssal","深渊","Claws","魔爪"),
  path("Bloodline","Arcane","奥术",[
    pool("blood-object","Bonded object (object only)","奥术联结（仅物品）",1,"use",{feature:"bloodObject"}),
    pool("metamagic-adept","Metamagic adept","超魔专擅",3,"use",{...every(3,4),end:19})]),
  blood("Celestial","天界","Heavenly fire","天堂之火",pool("wings","Wings of heaven","天堂之翼",9,"minute",{...perLevel,unlimitedAt:20}),
    pool("conviction","Conviction","坚定信念",15)),
  blood("Destined","命运","Touch of destiny","命运之触",pool("meant","It was meant to be","命中注定",9,"use",every(9,8)),
    pool("reach","Within reach","触及命运",15),pool("destiny","Destiny realized","天命所归",20)),
  blood("Draconic","龙脉","Claws","龙爪",pool("breath","Breath weapon","喷吐龙息",9,"use",surge)),
  blood("Elemental","元素","Elemental ray","元素射线",pool("blast","Elemental blast","元素爆发",9,"use",surge)),
  blood("Fey","精类","Laughing touch","笑料之触",pool("glance","Fleeting glance","眼难及",9,"round",perLevel),
    pool("shadow-walk","Shadow walk","阴影行走",20)),
  blood("Infernal","地狱","Corrupting touch","腐化之触",pool("hellfire","Hellfire","地狱火",9,"use",surge)),
  blood("Undead","不死","Grave touch","墓穴之触",pool("grasp","Grasp of the dead","死亡之握",9,"use",surge),
    pool("incorporeal","Incorporeal form","虚无形态",15))
];

function domain(en:string,cn:string,first:string,firstCn:string,second?:Allowance) {
  const id=`domain-${en.toLowerCase()}`;
  const powers:Allowance[]=[];
  if (first) {
    const formula:Formula=en==="Animal"?{base:3,growth:1}:en==="Liberation"?perLevel:{base:3,ability:"wis"};
    powers.push(pool(id,first,firstCn,1,["Animal","Liberation","Plant"].includes(en)?"round":"use",formula));
  }
  if (second) powers.push(second);
  return path("Domain",en,cn,powers);
}
const uses=(id:string,en:string,cn:string)=>pool(id,en,cn,8,"use",every(8,4));
const rounds=(id:string,en:string,cn:string,start=8)=>pool(id,en,cn,start,"round",perLevel);
const domains=[
  domain("Air","气","Lightning arc","电弧"),
  domain("Animal","动物","Speak with animals","动物交谈"),
  domain("Artifice","手艺","Artificer's touch","技工之触",uses("dancing","Dancing weapons","舞空武器")),
  domain("Chaos","混乱","Touch of chaos","混乱之触",uses("chaos-blade","Chaos blade","混沌之刃")),
  domain("Charm","魅惑","Dazing touch","晕眩之触",rounds("smile","Charming smile","魅惑微笑")),
  domain("Community","团队","Calming touch","镇定接触",uses("unity","Unity","团结")),
  domain("Darkness","黑暗","Touch of darkness","黑暗接触",pool("eyes","Eyes of darkness","黑暗之眼",8,"round",{...perLevel,divisor:2})),
  domain("Death","死亡","Bleeding touch","流血接触"),
  domain("Destruction","毁灭","Destructive smite","毁灭打击",rounds("destructive","Destructive aura","毁灭灵氲")),
  domain("Earth","土","Acid dart","酸蚀镖"),
  domain("Evil","邪恶","Touch of evil","邪恶之触",uses("scythe","Scythe of evil","秽恶之镰")),
  domain("Fire","火","Fire bolt","火箭"),
  domain("Glory","荣耀","Touch of glory","光荣触摸",rounds("presence","Divine presence","神力光临")),
  domain("Good","善良","Touch of good","善良之触",uses("lance","Holy lance","神圣之枪")),
  domain("Healing","医疗","Rebuke death","制止死亡"),
  domain("Knowledge","知识","","",rounds("viewing","Remote viewing","远处观察",6)),
  domain("Law","秩序","Touch of law","秩序之触",uses("staff","Staff of order","律理之杖")),
  domain("Liberation","解放","Liberation","解放",rounds("freedom","Freedom's call","自由呼声")),
  domain("Luck","机运","Bit of luck","小幸运",pool("fortune","Good fortune","好运",6,"use",every(6,6))),
  domain("Madness","狂乱","Vision of madness","狂乱感知",rounds("madness","Aura of madness","狂乱灵氲")),
  domain("Magic","魔法","Hand of the acolyte","随从之手",uses("dispel","Dispelling touch","驱散之触")),
  domain("Nobility","高贵","Inspiring word","豪言壮语"),
  domain("Plant","植物","Wooden fist","木拳",rounds("bramble","Bramble armor","荆棘护甲",6)),
  domain("Protection","保护","Resistant touch","抗力之触",rounds("protection","Aura of protection","保护灵氲")),
  domain("Repose","安眠","Gentle rest","温柔休息",rounds("ward","Ward against death","防护死亡")),
  domain("Rune","符文","Blast rune","爆发符文"),
  domain("Strength","力量","Strength surge","力量满溢",rounds("might","Might of the gods","神力")),
  domain("Sun","太阳","","",rounds("nimbus","Nimbus of light","光轮")),
  domain("Travel","旅行","Agile feet","灵巧步伐",pool("hop","Dimensional hop","空间跳跃",8,"foot",{base:0,growth:10})),
  domain("Trickery","诡术","Copycat","复制幻象",rounds("illusion","Master's illusion","大师幻觉")),
  domain("War","战争","Battle rage","战斗狂暴",rounds("weapon-master","Weapon master","武器大师")),
  domain("Water","水","Icicle","冰柱"),
  domain("Weather","天气","Storm burst","风暴冲击",pool("lightning","Lightning lord","闪电主宰",8,"use",perLevel))
];
const nature=domains.filter(d=>["air","animal","earth","fire","plant","water","weather"].includes(d.id))
  .map(d=>({...d,pools:d.pools.map(p=>({...p,id:`nature-${p.id}`}))}));
const options:Record<string,ReturnType<typeof path>[]>={
  wizard:schools,sorcerer:bloodlines,cleric:domains,druid:nature,
  barbarian:[{id:"vigor",en:"Renewed vigor",cn:"重生之力",source:"https://aonprd.com/BarbarianRagePowers.aspx?Type=Defensive",
    pools:[pool("vigor","Renewed vigor","重生之力",4)]}]
};
export function allowances(job:string) {
  const pools=Object.entries(fixed).find(([id])=>job===id)?.[1];
  if (!pools) throw Error(`Missing class pool registry: ${job}`);
  return {pools,options:options[job]??[]};
}
