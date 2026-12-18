import type { WidgetDef } from "./contract";

export const characterDefs:WidgetDef[]=[
  {id:"header-identity",cn:"身份与成长",en:"Identity & advancement",fields:[
    ["portrait","头像","Portrait"],["name","姓名","Name"],["level","等级 / HD","Level / HD"],["classes","职业","Classes"],
    ["race","种族","Race"],["size","体型","Size"],["alignment","阵营","Alignment"],["faith","信仰","Faith"],
    ["gender","性别","Gender"],["age","年龄","Age"],["height","身高","Height"],["weight","体重","Weight"],
    ["experience","经验","XP"],["profile","档案","Profile"],["advance","成长","Advance"]
  ]},
  {id:"vitals-hp",cn:"生命与伤势",en:"Health & wounds",fields:[
    ["hpCurrent","当前 HP","Current HP"],["hpMax","最大 HP","Max HP"],["hpTemp","临时 HP","Temp HP"],
    ["nonlethal","非致命伤","Nonlethal"],["life","生命状态","Life"],["woundBadge","伤势档位","Wound threshold"],
    ["permission","改值权限","Editing"],["adjust","伤势调整","Adjust"],["rest","休息","Rest"],["undo","撤回","Undo"]
  ]},
  {id:"defenses-table",cn:"防御与豁免",en:"Defenses & saves",fields:[
    ["ac","AC","AC"],["touch","接触","Touch"],["flat","措手不及","Flat-footed"],["cmd","CMD","CMD"],
    ["flatCmd","措手不及 CMD","Flat CMD"],["fort","强韧","Fortitude"],["ref","反射","Reflex"],["will","意志","Will"],["sr","法抗","SR"]
  ]},
  {id:"speeds-senses",cn:"移动与感知",en:"Movement & senses",fields:[
    ["land","陆行","Land"],["climb","攀爬","Climb"],["swim","游泳","Swim"],["burrow","掘地","Burrow"],
    ["fly","飞行","Fly"],["maneuverability","机动性","Maneuverability"],["senses","感官","Senses"],["languages","语言","Languages"]
  ]},
  {id:"quick-actions",cn:"快捷操作",en:"Quick actions",fields:[
    ["search","检索","Catalog"],["spells","法术","Spells"],["party","团队经济","Economy"],["profile","档案","Profile"],
    ["market","交易","Trade"],["craft","制造","Crafting"],
    ["depth","生存","Survival"],["override","数值","Statistics"],["revert","升级","Level"],["mode","行动环境","Mode"]
  ]},
  {id:"abilities-grid",cn:"六大属性",en:"Abilities",columns:[
    ["ability","属性","Ability"],["base","原值","Base"],["score","总值","Score"],["mod","调整","Modifier"],
    ["damage","伤害","Damage"],["drain","吸取","Drain"],["penalty","减值","Penalty"],["roll","检定","Roll"]
  ]},
  {id:"attributes",cn:"护甲与体征",en:"Armor & physique",fields:[
    ["acp","检定减值","ACP"],["dexCap","敏捷上限","Max Dex"],["asf","奥术失败","ASF"],["size","体型","Size"],
    ["shape","体态","Stature"],["space","占格","Space"],["reach","触及","Reach"],["age","年龄档","Age category"],
    ["quadruped","四足","Quadruped"],["negative","负向等级","Negative levels"],["depth","调整","Edit"]
  ]},
  {id:"proficiencies",cn:"熟练、感官与语言",en:"Proficiencies, senses & languages",fields:[
    ["weapons","武器","Weapons"],["armor","护甲","Armor"],["senses","感官","Senses"],["languages","语言","Languages"],
    ["budget","语言名额","Language budget"],["profile","编辑","Edit"]
  ]},
  {id:"defense-details",cn:"特殊防御",en:"Special defenses",fields:[
    ["dr","伤害减免","DR"],["resistance","抗性","Resistance"],["immunity","免疫","Immunity"],
    ["vulnerability","弱点","Vulnerability"],["sr","法抗","SR"],["other","补充","Other"],["guard","编辑","Edit"],
    ["notes","防御备注","Defense notes"],["editNotes","档案","Profile"]
  ]},
  {id:"features-grouped",cn:"能力与专长",en:"Features & feats",fields:[
    ["quota","升级专长配额","Advancement feat slots"],["advance","升级","Advance"]
  ],columns:[
    ["name","名称","Name"],["source","来源","Source"],["action","动作","Action"],["uses","剩余","Remaining"],
    ["maximum","上限","Maximum"],["trigger","触发","Trigger"],
    ["spend","消耗","Spend"],["undo","撤回","Undo"]
  ],tools:[["add","添加","Add"]]},
  {id:"skills-table",cn:"技能与分支",en:"Skills & specialties",fields:[
    ["budget","技能点","Skill ranks"],["craft","工艺","Craft"],["perform","表演","Perform"],["profession","专业","Profession"],
    ["artistry","技艺","Artistry"],["lore","学识","Lore"],["hint","说明","Notes"],["addSkill","自定义技能","Custom skill"]
  ],columns:[
    ["name","技能","Skill"],["roll","检定","Roll"],["total","总值","Total"],["rank","阶数","Ranks"],["classSkill","本职","Class"],
    ["acp","减值","ACP"],["trained","受训","RT"],["ability","属性","Ability"],["modifier","调整","Modifier"],["misc","杂项","Misc"]
  ]},
  {id:"biography",cn:"背景故事",en:"Biography",fields:[["text","背景故事","Biography"]]},
  {id:"notes",cn:"冒险笔记",en:"Adventure notes",fields:[["text","冒险笔记","Notes"],["magic","魔法物品速查","Magic items"]]}
];
