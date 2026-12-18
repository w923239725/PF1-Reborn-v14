export const themes=["parchment","fantasy","classic","slate-blue","emerald-grove","custom"] as const;
export const sheetShapes=["classic","rounded","chamfered"] as const;
export const sheetDensities=["compact","comfortable","spacious"] as const;
export const defaultPalette=Object.freeze({accent:"#743b28",background:"#faf1df",surface:"#fffaef",text:"#30241b"});
export const cursorDefault="auto";
export const prereqModes=["soft","strict"] as const;
export const reactionModes=["off","highlight","banner"] as const;
export const chronicleSettings={
  chronicle:false,chronicleBattle:true,chronicleTravel:true,chronicleTime:true,chronicleLoot:true,
  chronicleTrade:true,chronicleCraft:true,chronicleGM:false,chronicleIC:false
} as const;
export const switches=[
  ["hudRangeRing","client",true],["fantasyCursor","client",false],
  ["gmPrep","world",true],
  ["quartermaster","world",true],
  ["formsSummons","world",true],
  ["sbc","world",true],
  ["crafting","world",true],["economy","world",true],["externalTrade","world",false],
  ["fx","client",true],["camera","client",false],["nativeHUD","client",true],
  ["externalHUD","client",true],["diceBridge","client",false],["portraitBridge","client",true]
] as const;
export const preferences=Object.freeze([
  Object.freeze({key:"xpMode",scope:"world",initial:"milestone"}),
  Object.freeze({key:"searchLimit",scope:"client",initial:10}),
  Object.freeze({key:"autoTracker",scope:"world",initial:true}),
  Object.freeze({key:"loadMode",scope:"world",initial:"light"}),
  Object.freeze({key:"timeMode",scope:"world",initial:"narrative"}),
  Object.freeze({key:"creationApproval",scope:"world",initial:false}),
  Object.freeze({key:"hpPermission",scope:"world",initial:"approval"}),
  Object.freeze({key:"woundsPC",scope:"world",initial:"off"}),
  Object.freeze({key:"woundsNPC",scope:"world",initial:"off"}),
  Object.freeze({key:"uiScale",scope:"client",initial:"100"}),
  Object.freeze({key:"highContrast",scope:"client",initial:false}),
  Object.freeze({key:"glossary",scope:"client",initial:true}),
  Object.freeze({key:"reactionAlert",scope:"client",initial:"highlight"}),
  Object.freeze({key:"prerequisiteMode",scope:"world",initial:prereqModes[0]}),
  Object.freeze({key:"settlement",scope:"world",initial:"chat"}),
  ...switches.map(([key,scope,initial])=>Object.freeze({key,scope,initial})),
  ...Object.entries(chronicleSettings).map(([key,initial])=>Object.freeze({key,scope:"world",initial})),
  Object.freeze({key:"lifecycle",scope:"client",initial:true}),
  Object.freeze({key:"theme",scope:"client",initial:themes[0]}),
  Object.freeze({key:"sheetLayout",scope:"client",initial:"classic-pf1"}),
  Object.freeze({key:"sheetShape",scope:"client",initial:sheetShapes[0]}),
  Object.freeze({key:"sheetDensity",scope:"client",initial:sheetDensities[0]}),
  Object.freeze({key:"customPalette",scope:"client",initial:defaultPalette} as const),
  Object.freeze({key:"cursorPack",scope:"client",initial:cursorDefault}),
  Object.freeze({key:"flow",scope:"client",initial:"assisted"})
]);
