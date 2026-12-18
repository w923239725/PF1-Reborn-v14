// Narrow declarations for the v14 globals used by this prototype, not runtime shims.
declare namespace foundry {
  namespace data.fields {
    class ArrayField {
      constructor(element:ObjectField,options:{required:boolean;nullable:boolean;initial:object[]});
    }
    class ObjectField {
      constructor(options: { required: boolean; nullable: boolean; initial: object | null });
    }
    class StringField {
      constructor(options: { required: boolean; initial: string });
    }
    class NumberField {
      constructor(options: {
        required: boolean;
        nullable: boolean;
        integer: boolean;
        initial: number | null;
        min?: number;
        max?: number;
      });
    }
    class BooleanField {
      constructor(options: { initial: boolean });
    }
    class SchemaField {
      constructor(fields: Record<string, NumberField | BooleanField | SchemaField>);
    }
  }
  namespace abstract {
    class TypeDataModel {
      _preCreate(data:object,options:object,user:LabUser):Promise<boolean|void>;
      prepareDerivedData(): void;
      static defineSchema(): Record<string, data.fields.NumberField | data.fields.SchemaField | data.fields.StringField | data.fields.ObjectField | data.fields.ArrayField>;
    }
  }
  namespace documents {
    class Actor {
      readonly _stats?:{modifiedTime:number|null};
      ownership?:{default?:number};
      delete():Promise<unknown>;
      clone(patch:Record<string,unknown>,options:{keepId:boolean}):Actor;
      reset():void;
      render(force:boolean):void;
      static create(data: Record<string, unknown>, options?: {keepId?:true;rebornReason?:string}): Promise<Actor | undefined>;
      updateSource(changes:object):unknown;
      items: Iterable<Item> & {get(id:string):Item|undefined};
      img:string;
      prototypeToken: {width:number;height:number;hidden?:boolean;schema?:{has(key:string):boolean};texture:{src:string}};
      getTokenDocument(data:Record<string,unknown>,options?:{parent:LabScene}):Promise<LabToken>;
      createEmbeddedDocuments(type:"Item",data:Record<string,unknown>[],options?:{keepId?:boolean;rebornLedger?:boolean;rebornReason?:string}):Promise<Item[]>;
      deleteEmbeddedDocuments(type:"Item",ids:string[],options?:{rebornLedger?:boolean}):Promise<Item[]>;
      toObject(): {system:Record<string,unknown> & Actor["system"];items?:{_id:string;system:Item["system"]}[]};
      sheet: LabSheet;
      visible: boolean;
      id: string;
      uuid: string;
      name: string;
      type: string;
      token: LabToken | null;
      isToken: boolean;
      isOwner: boolean;
      hasPlayerOwner: boolean;
      system: {
        readonly _source:{damage:{flat:number};loadout:import("./rules/loadout").Loadout};
        summary:string;
        venue:string;
        hazard:import("./core/types").Hazard|null;
        hazardKey:string;
        masterLink:import("./core/types").MasterLink|null;
        activePolymorph:import("./core/types").ActivePolymorph|null;
        creature?:({challengeRating?:number;creatureType?:string;traits?:string[];level?:number}&import("./governance/sources").Identity)|null;
        loadout:import("./rules/loadout").Loadout;
        spellFx:Record<string,import("./qol/fx").FxPreset>;
        defenseArray:import("./defense/model").DefenseArray;
        npcScores:Partial<import("./character/rules").Scores>;
        manualHD:number|null;
        manualSkills:import("./exchange/pf1-actor").ManualSkill[];
        stature:import("./rules/size").Stature;
        timed:{entries:import("./time/effects").Timed[]};
        abilityDamage:import("./character/rules").Scores;
        abilityDrain:import("./character/rules").Scores;
        nonlethal:number;
        experience:number;
        negativeLevels:{temp:number;permanent:number};
        survival:import("./depth/rules").Vitals["survival"];
        profile:import("./character/profile").Profile|null;
        biography:string;
        notes:string;
        woundOverride:number;
        woundMod:number;
        build: import("./character/rules").Build | null;
        bond: import("./character/rules").Bond | null;
        wallet: import("./character/rules").Wallet;
        rulings: import("./character/house").Ruling | null;
        house:import("./character/house").Rules;
        extensions: import("./character/rules").Extensions;
        lastRest:number|null;
        secret:boolean;
        spellSlots: import("./spells/books").Books;
        magic: { undead: boolean; favored: number; natural: boolean; bow: boolean; armor: number; shield: number; enhancement: number };
        initiative: number;
        speed: number | null;
        battle: {
          reach:number;minimum:number;
          threatens: boolean; reflexes: boolean; opportunities: number; strikes: number;
          level: number; slots: number; dc: number; sr: number;
          fort: number | null; ref: number | null; will: number | null;
        };
        hp: { value: number; max: number; temp: number };
        ac: number;
        defenses: { touch: number | null; flat: number | null; flatTouch: number | null; maneuver: number | null; flatManeuver?:number|null };
        dr: number;
        energy: Record<import("./rules/mitigation").EnergyType, { resistance: number; immune: boolean }>;
        damage: import("./rules/attack").DamageProfile;
        attack: { base: number; cmb: number | null; morale: number; markedMorale: number };
      };
      getFlag(scope: string, key: string): unknown;
      setFlag(scope: string, key: string, value: string | null): Promise<Actor | undefined>;
      update(changes: Record<string, unknown>,options?:{rebornReason?:string}): Promise<Actor | undefined>;
      testUserPermission(user: LabUser, permission: "OWNER" | "OBSERVER"): boolean;
    }
    class Item {
      updateSource(changes:object):unknown;
      uuid:string;
      sort:number;
      getFlag(scope:string,key:string):unknown;
      _stats:{modifiedTime:number|null};
      constructor(data:Record<string,unknown>);
      img:string;
      parent:Actor|null;
      isOwner:boolean;
      toObject():{system:object};
      id:string;
      update(data:Record<string,unknown>,options?:{rebornLedger?:boolean;rebornReason?:string;rebornRefund?:string}):Promise<Item|undefined>;
      name: string;
      type: string;
      visible: boolean;
      system: {readonly _source?:Readonly<Record<string,unknown>>;branch?:string;rank?:number;path?:string;secondPath?:string;enabled?:boolean;sizeChange?:import("./rules/size").SizeChange|null;technique?:import("./rules/technique").Technique|null;contentId?: string; summary?: string;house:import("./character/house").Rules;price:number;reserved:string;
        details?:import("./item/contract").ItemDetails|null;
        featureKind?:""|"feat"|"trait"|"classFeat"|"racial"|"other";
        product:import("./economy/ledger").Product|null} & import("./character/rules").Gear & import("./governance/sources").Identity;
      sheet: LabSheet;
      testUserPermission(user: LabUser, permission: "OBSERVER"): boolean;
    }
    class JournalEntry {
      static create(data: {
        name: string; ownership: { default: number };
        pages: { name: string; type: "text"; text: { content: string } }[];
      }): Promise<JournalEntry | undefined>;
    }
    class Combat {
      static create(data:object,options:{keepId:true;keepEmbeddedIds:true}):Promise<Combat|undefined>;
      delete():Promise<unknown>;
      createEmbeddedDocuments(type:"Combatant",data:object[],options:{keepId:true}):Promise<LabCombatant[]>;
      id: string;
      active: boolean;
      started: boolean;
      round: number;
      turn: number;
      combatant: LabCombatant | null;
      turns: LabCombatant[];
      combatants: Iterable<LabCombatant>;
      scene: LabScene | null;
      endCombat(): Promise<Combat>;
      nextTurn(): Promise<Combat>;
      getFlag(scope: string, key: string): unknown;
      update(changes: Record<string, unknown>): Promise<Combat | undefined>;
      protected _sortCombatants(a: LabCombatant, b: LabCombatant): number;
    }
    class ChatMessage {
      static create(data: {
        content: string; whisper: string[]; flags: Record<string, unknown>;
        flavor?: string; rolls?: dice.Roll[];
      }): Promise<LabMessage | undefined>;
    }
  }
  namespace dice {
    class Roll {
      constructor(formula: string);
      toJSON():{evaluated:boolean};
      static fromData(data:object):Roll;
      formula: string;
      total: number;
      dice: { faces: number; values: number[] }[];
      evaluate(options?: { allowInteractive: boolean }): Promise<Roll>;
    }
  }
  namespace utils {
    function escapeHTML(value: string): string;
    function flattenObject(data: object): Record<string, unknown>;
    function expandObject(data:object):Record<string,unknown>;
    function mergeObject<T extends object>(a:T,b:object,options:{inplace:false;applyOperators:true}):T;
    function setProperty(data: object, path: string, value: unknown): boolean;
    function randomID(): string;
  }
  namespace applications {
    const instances:Map<string,{collection?:unknown;element?:HTMLElement|null;render(options:{force:true}):Promise<unknown>}>;
    namespace handlebars {
      function renderTemplate(path: string, context: Record<string, unknown>): Promise<string>;
    }
    namespace sheets {
      class ActorSheetV2 { actor: documents.Actor }
      class ItemSheetV2 { item: documents.Item }
    }
    namespace api {
      class DialogV2 extends EventTarget {
        constructor(options:{classes?:string[];window:{title:string;resizable:boolean;contentClasses?:string[]};
          position:{width:number};content:string;modal:boolean;
          buttons:{action:string;label:string;type:"button";disabled?:boolean}[]});
        element:HTMLElement;
        render(options:{force:true}):Promise<unknown>;
        close(options:{animate:false}):Promise<unknown>;
        setPosition(position:{left?:null;top?:null}):void;
        static input(options: {
          window: { title: string }; content: string; rejectClose: false;
          render?: (event:Event,dialog:{element:HTMLElement})=>void;
          ok: { label: string };
        }): Promise<Record<string, unknown> | null>;
        static confirm(options: {
          window: { title: string }; content: string; rejectClose: false
          yes?: { label: string; disabled: boolean };
          no?: { label: string };
          render?: (event: Event, dialog: { element: HTMLElement; setPosition(position: { height: "auto" }): void }) => void;
        }): Promise<boolean | null>;
      }
      class HandlebarsSheet {
        static DEFAULT_OPTIONS: {
          tag: string;
          form: { submitOnChange: boolean; closeOnSubmit: boolean };
          position: { width: number };
        };
        static PARTS: Record<string, { template: string }>;
      }
      function HandlebarsApplicationMixin(
        sheet: typeof sheets.ActorSheetV2 | typeof sheets.ItemSheetV2
      ): typeof HandlebarsSheet;
    }
    namespace apps.DocumentSheetConfig {
      function registerSheet(
        document: typeof documents.Actor | typeof documents.Item,
        scope: string,
        sheet: typeof api.HandlebarsSheet,
        options: { label: string; types: string[]; makeDefault: boolean }
      ): void;
    }
  }
}

declare const CONFIG: {
  Scene:{documentClass:{create(data:object,options:{keepId:true;keepEmbeddedIds:true}):Promise<LabScene|undefined>}};
  Combat: { documentClass: typeof foundry.documents.Combat; initiative: { formula: string } };
  Actor: { dataModels: Record<"character" | "npc" | "hazard" | "loot", typeof foundry.abstract.TypeDataModel> };
  Item: { dataModels: Record<"gear" | "spell" | "feat" | "buff" | "race" | "class" | "trait" | "skill", typeof foundry.abstract.TypeDataModel> };
};
interface LabSheet {
  element?:HTMLElement;rendered:boolean;minimized:boolean;
  render(options: {force: true}): Promise<unknown>;
  minimize():Promise<unknown>;maximize():Promise<unknown>;
}
interface LabPack {
  getDocuments?(query:{_id__in:string[]}):Promise<foundry.documents.Actor[]>;
  ownership?:Record<string,string>;
  indexed?:boolean;
  index?:{has(id:string):boolean;get(id:string):{type?:string;img?:string;system?:import("./governance/sources").Identity & Partial<import("./character/rules").Gear> & {creature?:import("./governance/sources").Identity}}|undefined};
  collection: string;
  visible: boolean;
  documentName: string;
  testUserPermission(user: LabUser, permission: "OBSERVER"): boolean;
  getIndex(options?:{fields:string[]}): Promise<Iterable<{ _id: string; name: string; type?:string; flags?:Record<string,{formTemplate?:unknown}>;system?:import("./governance/sources").Identity & {identified?:boolean;creature?:NonNullable<foundry.documents.Actor["system"]["creature"]>;venue?:string;secret?:boolean;bond?:{master:string};masterLink?:{master:string}};prototypeToken?:{hidden:boolean} }>>;
  getDocument(id: string): Promise<foundry.documents.Item | foundry.documents.Actor | undefined>;
}
interface LabUser {
  role?:number;
  id: string;
  name: string;
  active: boolean;
  isGM: boolean;
  targets: Set<{ document: LabToken; isVisible: boolean }>;
}
interface LabMessage {
  _stats?:{createdTime?:number};
  delete():Promise<unknown>;
  content:string;
  style:number;
  speaker?:{actor?:string|null;token?:string|null;scene?:string|null;alias?:string|null};
  flags?:Record<string,unknown>;
  isRoll?:boolean;
  timestamp?:number;
  blind: boolean;
  id: string;
  isContentVisible: boolean;
  rolls: foundry.dice.Roll[];
  author: LabUser | null;
  whisper: string[];
  getFlag(scope: string, key: string): unknown;
}
interface LabScene {
  tokenVision?:boolean;
  navName?:string;
  width:number;height:number;shiftX:number;shiftY:number;padding:number;active:boolean;
  folder?:{id:string}|null;initialLevel:LabLevel;playlist?:{id:string}|null;
  lights:Iterable<{id:string;x:number;y:number}>;
  environment:{darknessLevel:number;darknessLock:boolean};
  getFlag(scope:string,key:string):unknown;
  update(data:object,options?:{autoReposition?:boolean;animate?:boolean}):Promise<LabScene|undefined>;
  toObject():Record<string,unknown>;
  delete():Promise<unknown>;
  activate():Promise<LabScene>;
  createEmbeddedDocuments(type:"Region",data:object[],options:{keepId:true}):Promise<LabRegion[]>;
  deleteEmbeddedDocuments(type:"Region",ids:string[]):Promise<LabRegion[]>;
  id: string;
  name:string;
  navigation:boolean;
  ownership:{default?:number};
  testUserPermission(user:LabUser,permission:"OBSERVER"):boolean;
  createEmbeddedDocuments(type:"Token",data:object[],options?:{keepId?:boolean;rebornReason?:string}):Promise<LabToken[]>;
  deleteEmbeddedDocuments(type:"Token",ids:string[]):Promise<LabToken[]>;
  regions: Iterable<LabRegion> & { size: number; get(id: string): LabRegion | undefined };
  grid: { type: number; distance: number; units: string; size: number };
  levels: Iterable<LabLevel> & { size: number;get(id:string):LabLevel|undefined };
  walls: Iterable<LabWall> & { size: number };
  dimensions: {sceneX:number;sceneY:number; sceneRect: { contains(x: number, y: number): boolean } };
  tokens: Iterable<LabToken> & { get(id: string): LabToken | undefined };
}
interface LabLevel {
  background?:{src?:string|null};
  id:string;name:string;elevation:{bottom:number|null;top:number|null;base:number};
}
interface LabWall {
  id:string;c:number[];levels:Set<string>;dir:number;move:number;sight:number;door:number;ds:number;
}
interface LabRegion {
  behaviors: Iterable<{type:string;disabled:boolean;system:{difficulties?:{walk?:number}}}> & {size: number};
  levels:Set<string>;
  elevation:{bottom:number|null;top:number|null};
  testPoint(point:{x:number;y:number;level:string;elevation:number}):boolean;
  getFlag(scope:string,key:string):unknown;
  update(data:Record<string,unknown>):Promise<LabRegion|undefined>;
  toObject():object;
  id: string;
  name: string;
  hidden: boolean;
  tokens: Set<LabToken>;
}
interface LabCombatant {
  sceneId?:string;
  tokenId?:string;
  actorId?:string;
  id: string;
  initiative: number | null;
  hidden: boolean;
  defeated: boolean;
  actor: foundry.documents.Actor | null;
  token: LabToken | null;
}
interface LabToken {
  texture:{src:string};
  updateSource(changes:object):unknown;
  getFlag(scope:string,key:string):unknown;
  level:string;
  x: number;
  y: number;
  elevation: number;
  width: number;
  height: number;
  disposition: number;
  object: { isVisible: boolean; controlled?:boolean;center?:{x:number;y:number};
    vision?:{active:boolean;fov?:{contains(x:number,y:number):boolean}} } | null;
  movement: { id: string; animation: { ended: Promise<void> } };
  move(destination: { x: number; y: number },options?:{animate:boolean}): Promise<boolean>;
  id: string;
  name: string;
  actorLink: boolean;
  actorId: string;
  hidden: boolean;
  parent: LabScene;
  actor: foundry.documents.Actor | null;
  baseActor: foundry.documents.Actor | null;
  delta: { toObject(): { system?: {
    hp?: { value?: number; temp?: number };
    nonlethal?:number;
    survival?:Partial<import("./depth/rules").Vitals["survival"]>;
    abilityDamage?:Partial<import("./character/rules").Scores>;
    abilityDrain?:Partial<import("./character/rules").Scores>;
    negativeLevels?:Partial<import("./depth/rules").Vitals["negativeLevels"]>;
    timed?:{entries?:import("./time/effects").Timed[]};
  } } };
  toObject(): { delta: object | null;flags?:object;_id:string;level:string;x:number;y:number;elevation:number;hidden?:boolean;_movementHistory?:unknown;_regions?:unknown;_stats?:unknown };
  update(changes: Record<string, unknown>,options?:{animate?:boolean;rebornPassage?:boolean;rebornReason?:string}): Promise<LabToken | undefined>;
}
declare const CONST: { USER_ROLES: { GAMEMASTER: number }; GRID_TYPES: { SQUARE: number };
  CHAT_MESSAGE_STYLES:{OTHER:number;OOC:number;IC:number;EMOTE:number} };
interface LabPlaylist {
  id:string;name:string;mode:number;playing:boolean;
  sounds:Iterable<{id:string;playing:boolean;pausedTime?:number|null}> & {size:number};
  playAll():Promise<unknown>;stopAll():Promise<unknown>;update(data:object):Promise<unknown>;
}
declare const game: {
  playlists:Iterable<LabPlaylist> & {get(id:string):LabPlaylist|undefined};
  folders:Iterable<{id:string;name:string;type:string}>;
  time:{worldTime:number;advance(delta:number,options?:{rebornClock:boolean;campMarker?:string}):Promise<unknown>};
  ready: boolean;
  combat: foundry.documents.Combat | null;
  combats: Iterable<foundry.documents.Combat>;
  world: { id: string };
  data: { users: { _id: string; name: string; role: number }[] };
  user: LabUser;
  users: Map<string, LabUser>;
  messages: Map<string, LabMessage>;
  scenes: Iterable<LabScene> & { active: LabScene | undefined; get(id: string): LabScene | undefined };
  actors: Iterable<foundry.documents.Actor> & { get(id: string): foundry.documents.Actor | undefined };
  items: Iterable<foundry.documents.Item>;
  packs: Iterable<LabPack> & { get(id:"world.rebornledger"):import("./economy/ledger").Register|undefined; get(id: string): LabPack | undefined };
  modules:Map<string,{id:string;active:boolean;version:string;flags?:Record<string,Record<string,unknown>>}>;
  system:{api?:unknown};
  dice3d?:{showForRoll(roll:foundry.dice.Roll,user:LabUser,synchronize:false,whisper:string[],blind:false):Promise<unknown>};
  socket: { connected: boolean };
  i18n: { lang: string; localize(key: string): string; format(key: string, data: Record<string, unknown>): string };
  settings: {
    storage:{get(scope:"world"):{getSetting(key:string):{id:string;_stats:{modifiedTime:number|null}}|undefined}|undefined};
    settings:Map<string,unknown>;
    get(scope:string,key:"sheetLayout"|"sheetShape"|"sheetDensity"):string;
    get(scope:string,key:"sheetWidgets"):Record<string,import("./sheet/layout").Customization>;
    set(scope:string,key:"sheetLayout"|"sheetShape"|"sheetDensity",value:string):Promise<unknown>;
    set(scope:string,key:"sheetWidgets",value:Record<string,import("./sheet/layout").Customization>):Promise<unknown>;
    register(scope:string,key:"sheetLayout"|"sheetShape"|"sheetDensity",options:{name:string;type:StringConstructor;scope:"client";config:true;choices:Record<string,string>;default:string;onChange:()=>void}):void;
    register(scope:string,key:"sheetWidgets",options:{scope:"client";type:ObjectConstructor;config:false;default:object;onChange:()=>void}):void;
    get(scope:string,key:"xpMode"):import("./character/experience").XPMode;
    get(scope:string,key:"timeMode"):"narrative"|"strict";
    get(scope:string,key:"encounterEpoch"):number;
    set(scope:string,key:"encounterEpoch",value:number):Promise<unknown>;
    register(scope:string,key:"encounterEpoch",options:{scope:"world";type:NumberConstructor;config:false;default:number}):void;
    set(scope:string,key:"timeMode",value:"narrative"|"strict"):Promise<unknown>;
    get(scope:string,key:"hpPermission"):"direct"|"approval"|"gm";
    get(scope:string,key:"creationApproval"):boolean;
    get(scope:string,key:"woundsPC"|"woundsNPC"):"off"|"standard"|"double";
    get(scope:string,key:"searchLimit"):number;
    register(scope:string,key:"xpMode",config:{name:string;scope:"world";config:true;type:StringConstructor;default:string;choices:Record<string,string>;onChange:()=>void}):void;
    register(scope:string,key:"searchLimit",config:{name:string;scope:"client";config:true;type:NumberConstructor;default:number;range:{min:number;max:number;step:number};onChange:()=>void}):void;
    get(scope:string,key:"marketReversalEpochs"):string[];
    set(scope:string,key:"marketReversalEpochs",value:string[]):Promise<unknown>;
    register(scope:string,key:"marketReversalEpochs",config:{scope:"world";config:false;type:ArrayConstructor;default:never[]}):void;
    get(scope:string,key:"partyRoster"):import("./quarter/state").Roster;
    set(scope:string,key:"partyRoster",value:import("./quarter/state").Roster):Promise<unknown>;
    register(scope:string,key:"partyRoster",options:{scope:"world";config:false;type:ObjectConstructor;default:object;onChange:()=>void}):void;
    get(scope:string,key:"loadMode"):"off"|"light"|"strict";
    register(scope:string,key:"loadMode",options:{scope:"world";config:true;name:string;type:StringConstructor;choices:Record<string,string>;default:string;onChange:()=>void}):void;
    get(scope:string,key:keyof typeof import("./preferences").chronicleSettings):boolean;
    set(scope:string,key:keyof typeof import("./preferences").chronicleSettings,value:boolean):Promise<unknown>;
    register(scope:string,key:keyof typeof import("./preferences").chronicleSettings,
      config:{name:string;scope:"world";config:boolean;type:BooleanConstructor;default:boolean;onChange:()=>void}):void;
    get(scope:string,key:"governance"):import("./governance/policy").Policy;
    set(scope:string,key:"governance",value:import("./governance/policy").Policy):Promise<unknown>;
    register(scope:string,key:"governance",config:{name:string;scope:"world";config:false;type:ObjectConstructor;default:object;onChange:()=>void}):void;
    get(scope:string,key:"locales"):import("./content/locale").Locales;
    set(scope:string,key:"locales",value:object):Promise<unknown>;
    register(scope:string,key:"locales",config:{name:string;scope:"world";config:false;type:ObjectConstructor;default:object;onChange:()=>void}):void;
    get(scope:string,key:"contentLanguage"):string;
    set(scope:string,key:"contentLanguage",value:string):Promise<unknown>;
    register(scope:string,key:"contentLanguage",config:{name:string;scope:"client";config:false;type:StringConstructor;default:string;onChange:()=>void}):void;
    get(scope:"core",key:"messageMode"):string;
    get(scope:string,key:"settlement"):string;
    set(scope:string,key:"settlement",mode:"auto"|"chat"):Promise<unknown>;
    register(scope:string,key:"settlement",options:{name:string;scope:"world";config:true;type:StringConstructor;default:string;choices:Record<string,string>}):void;
    get(scope:string,key:"flow"):string;
    get(scope:string,key:"theme"|"cursorPack"):string;
    get(scope:string,key:"prerequisiteMode"):string;
    register(scope:string,key:"prerequisiteMode",config:{name:string;hint:string;scope:"world";config:true;type:StringConstructor;default:string;choices:Record<string,string>}):void;
    set(scope:string,key:"theme"|"cursorPack",value:string):Promise<unknown>;
    register(scope:string,key:"theme"|"cursorPack",config:{name:string;hint:string;scope:"client";config:true;type:StringConstructor;default:string;
      choices:Record<string,string>;onChange:()=>void}):void;
    register(scope:string,key:"flow",options:{name:string;scope:"client";config:true;type:StringConstructor;default:string;choices:Record<string,string>}):void;
    get(scope:string,key:"reactionAlert"):string;
    register(scope:string,key:"reactionAlert",config:{name:string;scope:"client";type:StringConstructor;default:string;choices:Record<string,string>;config:true;onChange:()=>void}):void;
    get(scope:string,key:typeof import("./preferences").switches[number][0]):boolean;
    register(scope:string,key:typeof import("./preferences").switches[number][0],
      config:{name:string;scope:"world"|"client";type:BooleanConstructor;default:boolean;config:true;requiresReload?:boolean;onChange?:()=>void}):void;
    get(scope:string,key:"house"):import("./character/house").Rules;
    set(scope:string,key:"house",data:import("./character/house").Rules):Promise<unknown>;
    register(scope:string,key:"house",config:{scope:"world";type:ObjectConstructor;default:object;config:false;onChange:()=>void}):void;
    get(scope: string,key:"summons"):import("./character/lifecycle").Summon[];
    set(scope: string,key:"summons",value:import("./character/lifecycle").Summon[]):Promise<unknown>;
    register(scope:string,key:"summons",options:{scope:"world";config:false;type:ArrayConstructor;default:never[]}):void;
    get(scope: string, key: "translations"): Record<string, {name: string; description?: string}>;
    set(scope: string, key: "translations", value: object): Promise<unknown>;
    register(scope: string, key: "translations", config: {name:string;scope:"world";type:ObjectConstructor;default:object;config:false;onChange:()=>void}): void;
    get(scope: string, key: "lifecycle"): boolean;
    register(scope: string, key: "lifecycle", config: {name: string; scope: "client"; type: BooleanConstructor; default: boolean; config: boolean}): void;
    get(scope: string, key: "labGM"): string;
    register(scope: string, key: "labGM", config: {
      name: string; scope: "world"; config: boolean; type: StringConstructor;
      default: string; choices: Record<string, string>;
    }): void;
  };
};
declare const ui: {
  actors?:{render():unknown};
  journal?:{render():unknown};
  combat?:{render():unknown};
  chat: { updateMessage(message: LabMessage): Promise<void> };
  notifications: { info(text: string): void; error(text: string): void; warn(text: string): void };
};
declare const Hooks: {
  on(event:"ready"|"updateScene"|"canvasReady"|"updateCombat"|"updateWorldTime"|"deleteActor"|"updateUser"|"userConnected"|"createCombat"|"deleteCombat"|"createCombatant"|"updateCombatant"|"deleteCombatant",callback:()=>void):void;
  on(event:"createChatMessage",callback:(message:LabMessage,options:unknown,userId:string)=>void):void;
  on(event:"deleteChatMessage",callback:(message:LabMessage)=>void):void;
  on(event:"createToken"|"deleteToken",callback:(token:LabToken)=>void):void;
  on(event:"createActor"|"deleteActor",callback:(actor:foundry.documents.Actor)=>void):void;
  on(event:"renderApplicationV2"|"renderDialogV2",callback:(app:unknown,html:HTMLElement)=>void):void;
  on(event:"closeApplicationV2",callback:(app:object)=>void):void;
  on(event:"renderSceneConfig",callback:(app:{document:LabScene},html:HTMLElement)=>void):void;
  on(event:"setup",callback:()=>void):void;
  on(event:"renderCompendium",callback:(app:{collection:LabPack},html:HTMLElement)=>void):void;
  on(event:"preCreateActor"|"preUpdateActor",callback:(a:foundry.documents.Actor,data:object,options:{rebornReason?:string},userId:string)=>false|void):void;
  on(event:"preCreateItem"|"preUpdateItem",callback:(i:foundry.documents.Item,data:object,options:{rebornReason?:string;rebornLedger?:boolean;rebornRefund?:string},userId:string)=>false|void):void;
  on(event:"preCreateToken"|"preUpdateToken",callback:(t:LabToken,data:object,options:{rebornReason?:string},userId:string)=>false|void):void;
  on(event:`pf1-reborn.${string}`,callback:(data:NonNullable<ReturnType<typeof import("./lifecycle").project>>)=>void):void;
  on(event:"renderGearSheet"|"renderSpellSheet",callback:(sheet:foundry.applications.sheets.ItemSheetV2,html:HTMLElement)=>void):void;
  on(event:"preUpdateItem",callback:(item:foundry.documents.Item,changes:object,options:{rebornLedger?:boolean})=>boolean|undefined):void;
  on(event:"preCreateItem",callback:(item:foundry.documents.Item,data:object,options:{rebornLedger?:boolean})=>boolean|undefined):void;
  on(event:"preDeleteItem",callback:(item:foundry.documents.Item,options:{rebornLedger?:boolean})=>boolean|undefined):void;
  on(event: "renderActorDirectory" | "renderItemDirectory" | "renderCompendiumDirectory" | "renderSceneDirectory" | "renderJournalDirectory", callback: (app: unknown, html: HTMLElement) => void): void;
  on(event:"updateScene",callback:(scene:LabScene,changes:{active?:boolean})=>void):void;
  on(event:"updateCombat",callback:(combat:foundry.documents.Combat,changes:object)=>void):void;
  on(event: "renderSpellSheet", callback: (sheet: foundry.applications.sheets.ItemSheetV2, html: HTMLElement) => void): void;
  on(event: "createWall" | "updateWall" | "deleteWall" | "updateScene" | "updateLevel" | "updateRegion" | "deleteRegion" | "updateCombat" | "canvasReady" | "ready" |
    "deleteCombat" | "updateWorldTime" | "createToken" | "sightRefresh" | "deleteToken" | "deleteScene" | "deleteActor" | "createUser" | "updateUser" | "deleteUser" | "createCombatant" | "updateCombatant" | "deleteCombatant", callback: () => void): void;
  on(event:"createSetting"|"updateSetting"|"deleteSetting",callback:(setting:{key:string})=>void):void;
  on(event:"createItem"|"deleteItem"|"updateItem",callback:(item:foundry.documents.Item)=>void):void;
  on(event:"updateActorDelta",callback:(delta:{parent:LabToken})=>void):void;
  on(event:"controlToken"|"sightRefresh"|"canvasTearDown"|"userConnected"|"ready"|"updateUser"|"canvasReady"|
    "createCombat"|"collapseSidebar"|"renderSidebar"|"renderHotbar"|"updateActorDelta",callback:()=>void):void;
  on(event:"updateJournalEntry",callback:(doc:{id:string;pack?:string;getFlag(scope:string,key:"combatPrivate"):Record<string,string>|undefined})=>void):void;
  on(event:"updateWorldTime",callback:(time:number,delta:number,options?:{rebornClock?:boolean})=>void):void;
  on(event:"updateWorldTime",callback:(time:number,delta:number,options:{campMarker?:string},userId:string)=>void):number;
  on(event:"preUpdateActorDelta",callback:(doc:{syntheticActor?:foundry.documents.Actor;parent:LabToken;toObject():object},changes:object,options:{rebornReason?:string},userId:string)=>boolean|void):void;
  events: Record<string, {id: number; once: boolean; fn: (data: unknown) => unknown}[]>;
  off(key: string, id: number): void;
  on(event: "combatTurnChange", callback: (c: foundry.documents.Combat, previous: {round: number; turn: number}, current: {round: number; turn: number}) => void): void;
  once(event: "init", callback: () => void): void;
  on(event: "renderCreatureSheet"|"renderCoreActorSheet", callback: (sheet: foundry.applications.sheets.ActorSheetV2, html: HTMLElement) => void): void;
  on(event: "closeCreatureSheet", callback: (sheet: foundry.applications.sheets.ActorSheetV2) => void): void;
  on(event: "renderChatMessageHTML", callback: (message: LabMessage, html: HTMLElement) => void): void;
  on(event: "renderCombatTracker", callback: (app: { viewed: foundry.documents.Combat | null }, html: HTMLElement) => void): void;
  on(event:"moveToken",callback:(token:LabToken,move:{id:string;method:string;origin:LabPoint;destination:LabPoint;pending:{waypoints:unknown[]}},options:{rebornPassage?:boolean;isUndo?:boolean},user:LabUser)=>void):void;
  on(event: "preUpdateActor", callback: (actor: foundry.documents.Actor, changes: object) => void): void;
  on(event: "preUpdateToken", callback: (token: LabToken, changes: object) => void): void;
  on(event: "updateActor", callback: (actor: foundry.documents.Actor, changes: object) => void): void;
  on(event: "updateActor" | "updateToken", callback: (doc: object, changes: object) => void): void;
};
interface LabPoint {x:number;y:number;level:string;elevation:number}
