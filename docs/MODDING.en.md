# PF1 Reborn mod developer handbook · v1.5.2

[简体中文](MODDING.md) · [Feature and setting index](FEATURE_INDEX.md) · [Player and GM guide](USER_GUIDE.en.md) · [Home](../README.en.md)

Use a [content pack](#content) for searchable entries, an archetype or option pool to extend an existing class, and the example below for a palette or sheet annotation. **Finding a catalog card does not imply rules automation.**

### Search and item sheet compatibility (1.5.12)

Register public names, aliases, categories and sources through content packs. Do not depend on select DOM: a search button can replace a long list. Filter by viewer permissions before indexing aliases, sources or previews.

Optional `system.details` holds local edits, not a new module registration API. Each of up to 32 `changes` has an allowed target, condition and type. Use integers, parentheses, arithmetic, `min`, `max`, `ceil`, `floor`, `@item.level` and known class levels such as `@classes.fighter.level`. Example: `min(5, floor(@item.level / 3) + 1)`. Expressions are limited to 160 characters and results to magnitude 999. No scripts, macros or dice expressions. Up to 12 `actions` can be stored; only a compatible selected template feeds the existing action service. Do not write GM journals, sealed goods, provenance or approval flags directly.

Since 1.5.13, `@level` reads total build levels; `@item.level` still reads the item's level. Advancement previews and approval both evaluate the proposed build. Only the designated GM can write `attackAmmo`, `bookOrigin` or `bookRuling-*`.

<a id="example"></a>
## 1. Install and remove a minimal mod

Stop your test host. Save these two files under `Data/modules/reborn-notes/` in the user data directory. Restart, enable the module in a PF1 Reborn test world and reload. No designated GM or access to actor data is needed.

**module.json**

```json
{
  "id": "reborn-notes",
  "title": "Reborn Notes",
  "version": "1.0.0",
  "compatibility": {"minimum": "14", "verified": "14.360", "maximum": "14"},
  "relationships": {"systems": [{"id": "pf1-reborn", "type": "system"}]},
  "esmodules": ["main.mjs"]
}
```

**main.mjs**

```js
Hooks.once("ready", () => {
  const mod = game.modules.get("reborn-notes");
  const api = game.system.api?.v1;
  if (game.system.id !== "pf1-reborn" || api?.version !== 1 || !mod?.active) return;
  const moduleId = mod.id;
  const off = [];
  const stop = () => { while (off.length) off.pop()(); };
  try {
    off.push(api.registerTheme({
      moduleId, id: `${moduleId}--lake`, name: "Lake",
      tokens: {accent: "#087f8c", "accent-text": "#ffffff"}
    }));
    off.push(api.registerPanel({
      moduleId, id: `${moduleId}--note`,
      render: ({type, language}) => ({
        label: language === "cn" ? "卡片类型" : "Sheet type", value: type
      })
    }));
    mod.api = Object.freeze({stop});
  } catch (error) {
    stop();
    throw error;
  }
});
```

1. Choose **Lake** in system settings. Open an observable creature sheet and check the theme and **Sheet type** row. This mod does not change user preferences.
2. Run `game.modules.get("reborn-notes").api.stop()` in the console. The row disappears and the theme falls back. Calling it again is harmless. This releases registrations on this page only.
3. Disable the module in Manage Modules and reload for a lasting uninstall. Reloading with it enabled registers it again. For data instead of scripts, build the separate [Field Notes example](../integrations/pf1-reborn-sample-pack/README.md).

<a id="api"></a>
## 2. Public surface and signatures

The system publishes frozen `game.system.api.v1` at `init`. Packs are processed at `setup`; wait for `ready` for ordinary work. Check the system ID and `version === 1`. The frozen `preferences` array describes `{key,scope,initial}` defaults, not live values or every setting. Use `game.settings.get("pf1-reborn", key)` for current values. `themeTokens` is a frozen array of color keys. All other members are below. **There is no generic write API.**

Signatures follow the [actual entry point](../src/integrations.ts). `async` means a Promise; the right column describes the fulfilled result. `unknown` means validated input, not arbitrary data; see the schemas below. The two `Intent` types differ. Each `off()` releases its own registration; dispose in reverse order. Catch exceptions and rejected promises, ask the user to refresh or consult the GM, and never blindly replay a write.

| Call | Result, permission and purpose |
|---|---|
| `subscribe(channel:"fx"\|"camera",callback:Listener)` | Client subscription; disposer returns whether it removed a listener. |
| `quoteTransfer(input:Intent)` | Read-only physical shop quote. |
| `async quoteVirtualShop(raw:Intent)` | Read-only virtual shop quote. |
| `registerTheme(manifest:unknown)` | Client theme → `off`. |
| `registerLayoutBlueprint(manifest:unknown)` | Register a data-only actor layout → idempotent `off`. |
| `registerCursorPack(manifest:unknown)` | Client cursor → `off`; image validation follows. |
| `registerImportAdapter(adapter:unknown)` | External converter → `off`; registration grants no file access. |
| `registerArtMap(provider:unknown)` | Local art suggestions → `off`. |
| `lookupArt(input:unknown)` | Frozen `{portrait?,token?}` or `null`, never changes artwork. |
| `registerPanel(provider:unknown)` | Observer sheet text row → `off`. |
| `registerBonusType(id:string,stacking:"highest"\|"sum"="highest")` | Designated online GM stacking type → `off`. |
| `registerRuleProvider(id:string,descriptor:unknown)` | Designated online GM modifier data → `off`. |
| `registerContentPack(value:unknown)` | Active module manifest → `off`; see section 4. |
| `getActorSummary(actorId:string)` | Frozen world character or NPC snapshot. |
| `getSpellbookSummary(actorId:string)` | World actor slot counts `{version,id,slots}`. |
| `getTokenSummary(sceneId:string,tokenId:string)` | Visible linked or unlinked token on the active scene. |
| `async searchCatalog(query:string,input:CatalogFilters={},options:Options={})` | Frozen permission-filtered hit array, `[]` if empty. |
| `async requestItemUse(actorId:string,itemId:string,targets:string[]=[])` | Local designated online GM review → `{status:"pending",requestId}`, not execution. |
| `listActions(token:string)` | Frozen current-token action list, including disabled actions. |
| `previewAction(token:string,kind:string)` | One `{kind,label,enabled,stamp}`, no roll. |
| `async requestAction(token:string,kind:string,stamp:string)` | Opens native flow; resolves to `undefined`, not a receipt. |
| `queryModifiers(token:string)` | Frozen `{stat,type,value,energy?,filter?}[]`, not a final total. |
| `portrait(actorId:string)` | With `portraitBridge`, ownership and visibility: `{img,prototypeToken:{texture:{src}}}`. |

`searchCatalog` accepts an optional `group`: `feat`, `trait`, `classFeat`, `racial`, `other`, `race`, `class`, `weapon`, `armor`, `shield`, `accessory`, `magic`, `consumable` or `supply`. Actor summaries include `flatCmd` and `wounds` (level, multiplier, penalty), not private notes.

### External HUD and quotes

`externalHUD`, independent of `nativeHUD`, gates all four HUD calls. Supply the visible, searchable, owned current-turn token **ID**. A GM must be designated. Declarations are `standard/move/swift/full/step/walk`, not charge or immediate; the designated GM also sees `battle/cast`. Submit the fresh `stamp` only after a click. Refresh stale or disabled actions rather than guessing a stamp. An online writer is required for requests.

```js
const api = game.system.api.v1;
const id = game.combat?.combatant?.token?.id;
if (id) {
  const move = api.previewAction(id, "move");
  if (move.enabled) console.log(move.label); // Wait for a click before requestAction.
}
```

Use world IDs for a visible NPC shop and owned PC buyer, integer quantities 1–1,000,000 and copper pieces. **Quotes neither reserve stock nor lock prices nor charge the buyer.**

- Physical `Intent={shop,buyer,item,quantity}`: `item` is the shop's embedded gear ID. Requires `economy`, sellable stock and sufficient funds. Synchronously returns a frozen object with the input fields, total `price` and `stock,name,revision,tradeGood?`. `revision` is a nonnegative integer.
- Virtual `Intent={shop,buyer,key,action,quantity}`: use SKU for `buy/probe` and buyer's embedded ID for `sell`; probes and wands require quantity 1. The Promise resolves to a frozen object with the input fields and `price,unit,name,cycle,revision,readOnly`. `revision` is a 64-character lowercase hexadecimal string, not an integer. Economy off or external trading makes it read-only.

### Summaries, search and MCP

Each read uses the **current client user**. Never relay a GM snapshot to players. At least Observer is required. Players cannot see secrets, hidden prototypes/tokens/combatants or followers with inaccessible masters. Tokens require the active scene, visibility and access to both base and actual actor; players must also observe the scene. `Unavailable` conceals existence. Do not guess on `Invalid`. Deep-frozen results are detached; do not share caches between users.

- Snapshots include `version,id,type,name,level,race,classes,resources,items,branches,traits,abilities,skills,spellbook`, `hp,ac,saves,bab,attack,cmb,cmd,speed,initiative,size,damage,profiles,conditions,inCombat,modifiers` and source status. `dr,sr,energy` and related defenses require GM or ownership. Unidentified gear exposes only `id,type,identified:false,name,weight`. Tokens add `sceneId,tokenId,actorLink,uuid`. Do not add every conditional modifier again. Hazard and loot are not combat actors.
- Each `slots[]` row has `book,level,capacity,remaining,restrictedRemaining,known,prepared,atWill`. For cantrips `remaining:null`; inspect `atWill`. Known/prepared are counts. Invalid slots may give `{error:"Invalid"}` inside `spellbook` but throw on direct lookup.
- `query` allows up to 200 characters. All `CatalogFilters` keys are optional. Unknown keys and the conflicting combinations below reject the request rather than returning an empty array.

| Filters | Types, limits and exclusions |
|---|---|
| `type`, `subtype` | `type` is one of the 12 native types below. `subtype` (gear/armor/shield/accessory/weapon/magic) implies `type:"gear"` and cannot accompany any other `type`, `packType:"Actor"`, `source:"token"` or `book`. |
| `source`, `packType` | `source` is pack/world/token. `packType` (Actor/Item) implies pack and rejects an explicit world or token source. |
| `sourceBook`, `sourcePack`, `book`, `level` | Book and pack IDs must match `[a-z][a-z0-9-]{0,63}` and exclude Object prototype keys. `book` is a class key from section 4; `level` is an integer from 0–30. For spells the class and level must match a single binding. |
| `size`, `creatureType`, `hasSpells`, `traits` | The first two are strings of at most 30 and 60 characters respectively. `hasSpells` is boolean. `traits` is an array of at most 40 strings, each 1–60 characters. |
| `challengeRating`, `limit` | CR is a number from 0–100 or `{min,max}` with ordered bounds defaulting to 0 and 100. `limit` is an integer from 1–1000, default 50. |

- `Options` accepts cancellation `signal`, exact `uuid` and booleans `inventory,stockOnly,labels,ranked,rankNames`. Use `inventory:true` for world inventories. Hits include `id,uuid,name,type,source`, optionally `contentId,pack,bindings,availability,reason` and other metadata. Restricted historical rows are not necessarily selectable.
- Try `await game.system.api.v1.searchCatalog("fireball",{type:"spell",book:"wizard",level:3,limit:5})`. Summaries take IDs, not search names. `requestItemUse` requires the active turn; use actor ID for linked tokens or `Scene.<id>.Token.<id>` for unlinked ones. Pass an embedded `itemId` and up to 100 distinct target token IDs; empty means current selection. The GM must match targets, approve preview and confirm application. No forcing unavailable, reserved, manual or stale requests. The [MCP bridge](../integrations/foundry-mcp-bridge/README.md) owns authentication and onward distribution.

## 3. Document boundaries

These are key `system` fields, not writable patches. See [models](../src/models.ts) and [registration](../src/main.ts). Characters and NPCs share `hp,ac,defenses,attack,damage,battle,loadout,spellSlots,stature,defenseArray,survival,abilityDamage,abilityDrain,negativeLevels,activePolymorph,masterLink,bond,extensions,secret`. Items share `contentId,sourceBook,sourcePack,sourcePage,summary,house,technique,fxPreset`; non-gear also has `enabled,sizeChange`. Do not infer missing provenance from names.

| Document | Native responsibility |
|---|---|
| `Actor.character` | `build` records race, scores and level steps; `experience` tracks XP. Unbuilt sheets retain manual totals. |
| `Actor.npc` | `npcScores,manualHD,manualSkills,creature`; shop `venue`. Unknown HD is `null`. |
| `Actor.hazard` | `hazard,hazardKey,secret,creature`; secret by default, for the designated full GM. |
| `Actor.loot` | `wallet,venue,secret,creature`; use native distribution, not PC logic. |
| `Item.race` | Reference; `build.race` determines formal race, no double counting. |
| `Item.class` | `rank,branch,path,secondPath`; resources depend on class progression. |
| `Item.trait` | Category and modifiers come from known definitions, not descriptions. |
| `Item.skill` | `rank,branch` attached to a native skill key. |
| `Item.feat` | Eligibility, prerequisites and established behavior resolve by identity. |
| `Item.gear` | `price` in cp, `weight` in lb; `quantity,carried,equipped,kind,defense,dexCap,penalty,product,reserved,identified,unidentifiedName,seal`. |
| `Item.spell` | Catalog bindings; preparation and expenditure live in actor `spellSlots`. |
| `Item.buff` | Toggle with `sizeChange` or whitelisted rules, not a manifest type. |

<a id="content"></a>
## 4. Content packs and growth limits (J-03)

Start with the [complete module.json](../integrations/pf1-reborn-sample-pack/module.json). Create matching real documents in the right compendiums. Put the following structure in `flags["pf1-reborn"].contentPack`; every client registers it at `setup`. Do not register twice. The designated GM can call `registerContentPack` locally to preview an active module; other clients accept only the declared object itself. Never include secrets in public flags.

```json
{
  "version": 1, "sourcePack": "field-guide", "priority": 0, "replacesPacks": [],
  "sourceBook": {"id": "field", "en": "Field Guide", "cn": "实地手册"},
  "entries": [{
    "pack": "items", "docId": "FieldGuideFeat01", "type": "feat",
    "contentId": "field-guide--pace", "sourcePage": "p. 1",
    "en": {"name": "Steady Pace", "description": "Mark the route."},
    "cn": {"name": "稳步", "description": "标记路线。"},
    "prerequisites": {"bab": 1}
  }]
}
```

`sourcePack` is the active module ID, `pack` the short collection name. New `contentId` uses `module--slug` (lowercase letter first, digits and hyphens allowed, ≤96 total); `docId` is a unique 16-character alphanumeric ID. Use 1–5000 entries per pack, ≤128 packs and ≤20000 entries overall. Bilingual labels and descriptions are plain text; only NPCs may override the book per row. Gear accepts `subtype,cl` (1–20). `prerequisites` checks scores, classes, skills, feats and more; feat dependencies must be core or local, with no cycles. See [prerequisites](../src/prereq/schema.ts) and [manifest validation](../src/governance/registry.ts).

Only spells may and must supply `bindings`, e.g. `bindings:[{book:"wizard",level:1}]`. Supply 1–7 rows per spell, at most one per class; list wizard and sorcerer separately. Levels must be integers: `bard` 0–6; `paladin` and `ranger` 1–4 only (no level 0); `cleric`, `druid`, `sorcerer` and `wizard` 0–9. New spell effects are L4.

**Optional fields since 1.5.2** (require system 1.5.2 when using them):

- A spell entry's top-level `action` defaults to `standard`. `swift` spends a swift action. `immediate` is selectable from the GM cast menu on another combatant's turn, subject to flat-footedness and the current or next swift budget. `full` spends a full round; the GM handles completion timing. `manual` records a spell slot on confirmation without spending a standard action; track longer casting times and actions separately. Same-ID replacements cannot change the original action. Non-spells cannot declare it.
- `classOption.slot:"choice"` consumes the native class choice for that advancement step. Only list class ranks that offer a native choice. At most one option may claim it, even across different pools. The saved `choice` is empty and grants no displaced native bonus. Omit `slot` for an independent pool.
- `prerequisites.features` accepts native whitelisted features or registered archetype and class option `contentId` values in the same pack, not internal grant keys, other packs or arbitrary items. Forward references are valid; self-dependencies and cycles including mixed feat and feature edges reject the pack. `lookupArt` can suggest artwork for readable, unsealed expansion entries regardless of their original image. Disposal restores native display; no suggestion is written to the document.

| Extension | Search | Build/import | Progression | Automation |
|---|---|---|---|---|
| New race or class | Yes | Reference drop, no new wizard choice | No new tables | No new chassis |
| Archetype or option (class/feat) | Yes | Choose on native class | Stored class-rank deltas | Implemented features only |
| Skill, trait or feat | Yes | Reference drop | Prerequisites and modeled eligibility, no new skill math | No arbitrary effects |
| Gear | Yes | Drop and equip valid fields | Not a level | Native weight, armor, etc.; no magic from prose |
| Spell | Yes | Eligible spellbooks only | Select and prepare by binding | New effects manual; same-ID core retains rules |
| NPC or character | Yes | Import native Actor | Existing builds only | Native action fields only |
| Hazard, loot or buff | Not in manifest | Native documents | No manifest progression | Not granted by manifest |

- `archetype:{classId:"class-barbarian",replaces:["fastMovement"],grants:[{id:"field-guide--pace",level:2}]}` is chosen at class rank one. `classOption:{classId:"class-barbarian",pool:"training",levels:[2,4],grants:[]}` allows one choice per pool per level step. Mutually exclusive on a row; local class/feat only, no self-grants. Earned deltas survive unloading; audit missing sources.
- `priority` ranges from −10000 to 10000, default 0. For identical IDs the highest eligible visible priority wins; ties sort by ascending `sourcePack`. Core overrides require positive priority and matching type; preserve exact spell bindings. Different IDs yield only to a higher-priority match of type and normalized English name explicitly targeting the lower pack in `replacesPacks`. Core namesake spell replacement must use the canonical ID. This does not delete packs. Disabled, unreadable or removed overrides yield to eligible sources without erasing imported copies.

## 5. Appearance, import and rules

Themes, cursors, import adapters, art and panel providers require an active `moduleId`. The `id` must be unique within its registry and must use `moduleId--slug`, e.g. `reborn-notes--lake`; `lake` alone is rejected. Themes, cursors and adapters also require `name`. Keep callbacks synchronous and light except for import conversion.

| Registries | Module ID and slug (match each part in full) | Limit per registry |
|---|---|---:|
| `registerTheme`, `registerCursorPack` | Module ID: `[a-z0-9][a-z0-9_-]{0,79}`. Slug: 1–80 lowercase letters or digits, optionally separated by single hyphens or underscores, never starting or ending with a separator. Full ID ≤162 characters; nonblank name ≤120. | 128 each |
| `registerLayoutBlueprint` | Active module; `id` is `moduleId--lowercase-slug`. Plain objects, dense arrays and scalars only. No accessors, scripts, styles or documents. | 32 |
| `registerArtMap`, `registerPanel` | Module ID: `[a-z][a-z0-9-]{0,63}`. Slug: `[a-z][a-z0-9-]*`. Both start with a lowercase letter and forbid underscores. Full ID ≤96 characters. | 64 each |
| `registerImportAdapter` | Module ID and slug each match `[a-z0-9][a-z0-9_-]{0,63}`. No `--` inside the slug. Nonblank name ≤128 characters. | 128 |

- **Theme**: supply at least one safe color in `tokens`. Scope is fixed to `[data-pf1-theme]`; CSS variables use `--pf1-theme-` plus one of `background`, `surface`, `control`, `text`, `muted`, `border`, `accent`, `accent-text`, `focus`, `success`, `danger`. Prefer hex. No selectors, URLs, stylesheets or injected `<style>`. Users select themes; missing ones fall back to `fantasy`.
- **Cursor**: `src` is `modules/<moduleId>/…png` or a PNG data URI. `size` is 32 or 64, square, ≤256 KiB. Automatic selection prefers higher finite `priority`, then ascending ID. Failed verification unregisters the cursor. Only selection IDs travel in presets.
- **Art**: `lookupArt({contentId?,name?})` needs at least one key. `lookup` gets a frozen query with normalized name; return `null` or local module paths `{portrait?,token?}` ending in webp/png/jpg/jpeg/avif. **Panel** `render({type,language})` gets frozen context only; return `null` or plain `{label,value}`, never DOM, documents or handlers. Both accept integer `priority` (±10000), higher first then ascending ID. Failures are skipped.
- **Import**: `extensions` contains 1–16 unique suffixes, each 1–16 lowercase letters or digits without dots. Only after per-file consent by the designated online full GM does `convert(bytes)` receive a nonempty `Uint8Array` copy ≤128 MiB. Return a native transfer ZIP directly or via a Promise: a `Uint8Array` backed by an ordinary `ArrayBuffer`, with a view length of 22 B–128 MiB inclusive. Raw buffers and views backed by `SharedArrayBuffer` are rejected. The 10-second timeout cannot preempt synchronous work; disposal cancels pending processing. Native checks, preflight and confirmation still apply; do not create documents directly.
- **Rules**: the designated online GM first calls `registerBonusType("field:focus","highest")`, then `registerRuleProvider("field:training",{modifiers:[{stat:"attack",type:"field:focus",value:1,when:"wounded"}]})`. Local only; re-register on reload. Use `namespace:key`, each part starts with a lowercase letter, allows lowercase letters, digits and hyphens, max 48 characters. `core` and `pf1-reborn` are reserved. `highest` takes the largest positive bonus, `sum` stacks by source. Removing a type also removes dependent providers.
- Optionally restrict by `actorId` (16 alphanumeric characters). Supply 1–32 `modifiers`: `stat` attack/damage/ac/save/ref/skill/speed/perception; `type` registered or luck/dodge/untyped/competence/morale/enhancement; `when` always (default)/wounded/bloodied/armored. `value` is an integer within ±100 or e.g. `{read:"level",per:4,add:0}`. Read level, `bab` or an ability modifier, floor after dividing by `per` (1–20), then add the constant. Skip formulas without a build. Data only, no callbacks. At most 128 registrations per kind. Evaluation sorts by ID and isolates failures, independent of Hook order.

### Layout blueprints

Register at module `ready`. Retain `off` and call it on shutdown. Registration adds a local choice without selecting it. Removal falls back to Classic without changing saved preferences. `data-pf1-layout`, `data-pf1-theme`, `data-pf1-shape` and `data-pf1-density` are independent.

```js
const off = game.system.api.v1.registerLayoutBlueprint({
  moduleId: "reborn-notes", id: "reborn-notes--brief", name: "Quick reference",
  mode: "tabbed",
  header: {id:"head", name:"Identity", widgets:[{id:"header-identity"}]},
  tabs: [{id:"combat", name:"Combat", columns:2, widgets:[
    {id:"combat-core", colSpan:2}, {id:"vitals-hp"}, {id:"defenses-table", collapsed:true}
  ]}],
  defaults: {"combat-core": {order:["initiative","cmb"], hidden:["rangedTotal"]}}
});
```

Use only `tabs` for `tabbed`, only `zones` for `flow`. In addition to `header`, declare 1–16 distinct regions with 1–4 columns and 1–32 unique widgets per region. `colSpan` defaults to 1 and cannot exceed the column count. `defaults` accepts registered widgets and their slots only. Local customization takes precedence until reset. See the definitions in `src/sheet/definitions.ts` and its siblings `combat`, `combat-attacks`, `inventory`, `spells` and `buffs`. Widgets use only authorized data and commands. Blueprints cannot add callbacks, HTML, arbitrary paths or CSS.

## 6. Events, translations and operating rules

Save the listener ID from `Hooks.on("pf1-reborn.actionResolved", listener)` and pass the same name and ID to `Hooks.off`. Seven read-only notifications: `actionDeclared`, `actionRolled`, `actionResolved`, `actionUndone`, `effectChanged`, `turnChanged`, `movementPaused`. Return values cannot veto actions.

`Listener` receives frozen `{version:1,stage,actionId,contentId,scene?,source?,targets,visibility,blind,change?,fxPreset?}`. `source` is a token ID. Targets have `token` plus permitted optional `hit,critical,saved,resisted,healing,damage[]` (`type,amount`). `visibility` is public/gm/whisper; `change` is enter/leave. Delivery requires `lifecycle`, is deferred and rechecks visibility. Hidden sources or no remaining visible targets can suppress it. Players do not see blind rolls. Presentation subscribers additionally require `fx` or `camera` and exclude blind rolls. Missing details are not misses.

**Babele**: the designated GM imports JSON or ZIP in Compendiums, selects a language and public Actor pack. A filename like `field-guide.actors.json` can identify a unique pack. Match by document ID or unique English original, embedded items only inside the parent:

```json
{"entries":{"FieldGuideWolf01":{"name":"山狼","items":{"Bite":{"name":"啮咬"}}}}}
```

Only sanitized `name,description,displayName` override display. Player and Trusted roles and every current non-GM must have Observer access. Never share secret or hidden actors, hazards, bound followers or sealed/unidentified embedded items. Preview ambiguity and gaps; recheck with a translation ZIP across worlds, not ordinary settings presets.

**Performance and safety**: filter indexes before paging details, cancel stale searches, release timers and listeners. Heavy imports and batches must use a Web Worker or yield in chunks. Never scan packs per frame, derivation or render. Do not relay secrets, recover unidentified names, inject scripts or trust a mod's claimed authority. Interface checks are not a process sandbox for third-party JS.

**Recovery**: native multiplayer flows use a restricted two-phase ledger with reservation, per-write read-back checks, compensation on failure or resumable undo. This is not a database transaction. Reconcile conflicts instead of replaying. Undo before ending combat; the last 20 reports for full GMs do not enable post-combat undo. The [historical contract](archive/p7a-content-contract.md) is for provenance, not a replacement for this reference.
