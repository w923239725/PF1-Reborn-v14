# PF1 Reborn (`v1.4.8`)

[简体中文](README.md) | **English**

**PF1 Reborn** is a native **Pathfinder 1e** game system rewritten from the ground up for **Foundry VTT v14** (verified on `14.360`). Designed to **reduce GM prep workload, speed up mid-to-high-level combat resolution, and keep every calculation explainable and undoable**, it ships with the complete Core Rulebook (CRB) structured catalog, pluggable sourcebook governance & Ban List, a GM Prep Toolkit (deferred encounter generator, paired stairs/portal Regions, interactive map grid calibrator), an original dark-gold fantasy UI with a bottom combat HUD, lossless legacy world & offline adventure migration with categorized media storage, and a native multi-language Babele integrator — with **zero mandatory third-party module dependencies**.

> **Feedback & Feature Requests**: International users are welcome to open **[GitHub Issues](https://github.com/w923239725/PF1-Reborn-v14/issues)**; Chinese-speaking users can also submit feedback directly via the **[Tencent Docs Feedback Form (QQ login, no GitHub account required)](https://docs.qq.com/smartsheet/form/bcRABHWtnxwz%2Ft00i2h%2Fv97z9U?tab=t00i2h)**.

[**User & GM Guide**](docs/USER_GUIDE.en.md) · [**操作指南（中文）**](docs/USER_GUIDE.md) · [Release Notes (`v1.4.8`)](RELEASE_NOTES_v1.4.8.md) · [Roadmap](ROADMAP.md) · [Offline World / Adventure Import Guide](docs/p9-world-import-cli.md) · [Sample Content Pack](integrations/pf1-reborn-sample-pack/README.md) · [License (`GPL-3.0`)](LICENSE) · [OGL v1.0a & Paizo CUP Notice](OGL-1.0a.txt) · [Optional MCP Bridge Adapter](integrations/foundry-mcp-bridge/README.md)

---

## Key Features

### 1. Complete Core Rulebook (CRB) Catalog & Pluggable Content Governance (`P10`)
All mechanical statistics and class spell levels are verified against [Archives of Nethys (AoN)](https://aonprd.com/), using OGL-safe public naming with zero proprietary Product Identity prose across three ready-to-use compendium packs (**1,304** structured entries / **1,308** total documents), with unified `sourceBook` tags on every item and creature:

| Pack / Category | Included Content & Scale |
|---|---|
| **Races & Classes** | All **7** core races and all **11** core classes (220 bilingual level 1–20 progression entries + 127 class & branch resource pool definitions, plus 1 Magus pool sample) |
| **Skills & Traits** | All **35** native skills + **57** dynamic Craft / Perform / Profession sub-skill branches (**92** total); **40** Basic Traits across Combat, Faith, Magic, and Social + 1 regional sample (**41** total) |
| **Feats** | All **176** official AoN CRB feats (49 General, 110 Combat, 9 Metamagic, 8 Item Creation), explicitly tagged with L1–L4 automation tiers |
| **Equipment & Magic Items** | **320** items (82 weapons & ammo, 21 armor/shields/extras, 124 adventuring/alchemical/tool supplies, and 93 iconic magic items including 48 with automatic worn bonuses, same-type stacking, and slot limits) |
| **Spells** | All **623** official AoN CRB level 0–9 spells (**1,455** bindings across the 7 core casting classes) + 33 frequently used supplemental spells (**656** spells total), tiered as L1 Auto / L2 Assist / L3 Record / L4 Manual |
| **Size Pack** | *Enlarge Person* / *Reduce Person* spells and 4 helper size buffs, linked directly to the 9-step size engine (attack/AC, CMB/CMD, weapon damage dice scaling, and reach) |

- **GM Sourcebook Toggles & Ban List**: From **Compendiums → Sourcebooks & Content Governance**, the designated GM can disable entire sourcebooks or content packs, or ban individual items/spells/feats/actors with a public reason. Players can still read greyed-out restricted entries and reasons, but cannot add, learn, or prepare them; existing owned entries stay intact, and the GM can grant single-item exceptions with an audit reason (stored on the document, never synced into shared presets).
- **Pluggable External Content Pack Contract**: Standard installs require zero extra modules; standalone data-only book modules can follow the [`integrations/pf1-reborn-sample-pack/`](integrations/pf1-reborn-sample-pack/README.md) template (uninstalling a pack preserves already-imported world documents).

### 2. High-Automation Combat Engine with GM Adjudication & Full Undo
- **One-Click Dual Resolution Modes**: World settings toggle between **Chat Card Confirmation** (default, with per-attack breakdown and post-roll overrides) and **Full Auto Pipeline**; each client also chooses Manual / Assisted / Auto workflow preferences.
- **Deep PF1 Combat Coverage**: Standard / Move / Swift / Full-Round / Immediate action economy, 5-foot step exclusivity, AoO prompts, multi-weapon loadouts, full-attack summary cards, mixed damage components & dual-condition DR bypass, critical confirmation with post-roll per-hit overrides, 4 metamagic families, grapple / invisibility / delay & ready, auto-applied buffs/conditions on failed saves, and oversized weapon + size-change scaling.
- **Native Foundry v14 Multi-Level Spatial Support**: Built on v14 `Scene Levels` and `Region` for cross-floor isolation, wall/door cover & line-of-effect prompts, difficult terrain, 10-ft reach, `Region` auras, and stairs / cross-scene portal transitions with interruption recovery.
- **Safe Multiplayer Ledger & Reverse Undo**: Clients submit intents only; the designated online GM verifies permissions serially and commits atomically via `modifyBatch`. A restricted GM ledger records before/after states for step-by-step reverse undo, interrupted-write recovery, and conflict detection — preventing duplicate debits, unlinked token corruption, or leaking hidden stats to players.

### 3. Three original themes and the combat dock
- **Interface theme**: Gilded Fantasy (`fantasy`, default) and Classic (`classic`) keep the compact dashboard. Classic PF1 Parchment (`legacy`) adds seven PC tabs, a header theme picker and **Summary → Full form** for editing. All three share the same data, permissions and undo. Client presets include the choice and support rollback.
- **Docked Bottom Combat HUD**: Left character nameplate (portrait, HP/temp HP bar, AC/Initiative badges, live status & spell duration timers), geometric action-economy pips (Standard / Move / Swift·Immediate / 5-ft Step / AoO), 4-tab action bar (Attacks & Full Attack, Spells by level, Consumables & Abilities, Tactical Toggles & Class Pools) with rich hover previews, and right-side turn controls & undo.
- **Full Fallback**: One-click collapse or disable the HUD per client; PC sheets, single-page compact NPC sheets, the native combat tracker, and chat approvals continue working independently.

### 4. GM Prep Toolkit (`P11`), Crafting Economy & No-Code House Rules
- **Table tools**: Daily buff presets and batch undo, private item identification, sortable HUD tiles, local range rings, optional Fantasy cursors, effect bindings and non-blocking reaction reminders. See the [guide](docs/USER_GUIDE.en.md#65-daily-buffs-and-identification).
- **Chronicle (off by default)**: The designated GM can record selected events, add chapters and notes, and export by game time, local date/time or chapter from Journals. All GM speech (including whispers) and player roleplay are separate opt-ins. Public exports exclude private records; keep full backups private.
- **Virtual shops**: Choose one of eight settlement presets in Actors. Filter by enabled sources, category, price and caster level without filling a merchant's inventory. Players inquire, buy or sell from a PC sheet. The designated GM confirms transactions and can reverse limited stock, payment and delivery together. Physical shops and loot stay separate.
- **GM Prep Toolkit (**Scenes → GM Prep Toolkit**, toggleable in World Settings)**:
  - **Deferred-Commit Random Encounter Generator**: Draft encounters by party APL, AoN XP budget tables, filtered enemy pools (automatically honoring Ban Lists & disabled sourcebooks), darkness/difficult terrain, and per-encounter treasure tables; preview, reroll, and save presets with zero world writes until you click **Deploy Encounter** (supports scene cloning or reusing an inactive scene, plus post-loot batch cleanup & undo).
  - **One-Click Paired Stairs & Cross-Scene Portal `Region`s**: Create linked two-way trigger zones with safe adjacent landing squares across floors or scenes, with atomic pair undo.
  - **Interactive Map Grid Calibrator (`3×3` / `5×5` / custom cells)**: Accessible from the Prep Toolkit, Scene Configuration, and Migration Preflight; drag a reference box, fine-tune with arrow keys, optionally scale canvas dimensions for fractional grid sizes (source image untouched), and shift existing walls, lights, and tokens with snapshot undo.
- **Bilingual SBC Importer & Compact NPC Sheet**: Paste English or Chinese statblocks to highlight missing or ambiguous fields and generate combat-ready single-page NPC sheets (multi-attacks, DR, resistances, and spell-like abilities).
- **Quick-Craft Workbench**: One-page builder for custom abilities, breath weapons, SLAs, or wondrous items with optional save-failure conditions.
- **Magic Crafting & Native Shops**: Unified pricing for new crafting and enhancement upgrades, crafting queues with cancel/undo semantics, potion / scroll / wand combat consumption & undo, concurrency-safe native shops (anti-oversell), and even loot splitting.
- **No-Code House Rules & Open `api.v1`**: Per-field GM overrides (delta or fixed value with one-click reset), declarative allowlisted Rule Elements, controlled rule Providers, 7 permission-filtered read-only lifecycle Hooks, and read-only summary/search APIs.
- **World Time & Cross-World Sync**: Selective GM world-time advancement (out-of-combat buff expiration, summon cleanup, crafting progress) and cross-world preset sync via shared presets or JSON export/import with rollback (includes governance rules, excludes per-document exception reasons).

### 5. Native Multi-Language Babele Integrator (No External Localization Mod Required)
- Built-in English and Simplified Chinese UI; import community Babele translation packs (`.json` or `.zip`) directly from the Compendium sidebar (**Integrate Translation Pack**) into per-language display slots (`cn`, `zh-TW`, `ja`, etc.).
- Matches entries across `contentId` → legacy ID → English name → OGL public alias / hash without ever altering mechanical numbers; preserves existing translations across system upgrades and supports incremental refreshes when community packs update. Each client chooses its own Content Language independently of Foundry's UI language.

### 6. Legacy migration and cross-system adventure imports
- **Live Legacy World Migration (Foundry `13.351` / PF1 `11.11` → v14)**: The companion **`pf1-reborn-export` `v1.4.8`** module supports **Mode A** (lightweight structure ZIP + media manifest for manual relative-path copy on large servers) and **Mode B** (bundled avatars/tokens/media up to 30 MiB per file / 85 MiB total), preserving prototype tokens, scene tiles, navigation bar visibility, journal pages, and optional passphrase-encrypted whisper archives without touching source files or injecting hidden adjustments.
- **Offline worlds and adventures (Foundry v9–v14)**: The designated GM can import maps, levels, static Regions, journals, tokens, tables, playlists and folders from PF2e, 5e, 3.5e and other systems. Confirm cross-system mode and choose a PF1 NPC or a placeholder. No foreign combat values, macros or Region behaviors are activated. Matching a compendium NPC creates a local copy; reimporting individual items does not change that copy.
  - **v9–v10 NeDB**: Drop small ZIPs directly into **Actors → Import adventure**.
  - **v11–v14 LevelDB**: Run `npm run convert:world` first. If metadata is incomplete, use `--core-version` with the actual major version. A manual choice must match the database format.
  - Hex and gridless maps retain their grid by default. To use a tactical map, choose 5 ft squares and open **Align 5 ft grid** from the report. Pixel positions are preserved.
- **Categorized Media Storage & Smart FilePicker Defaults**: Mode B bundled media and CLI `--copy-media` assets are SHA-256 deduplicated and organized into `Data/pf1-reborn-media/{actors,tokens,scenes,items,journals,audio}/`. Opening Foundry's native FilePicker on empty/default actor portraits, prototype tokens, items, or scene backgrounds automatically defaults to the matching category folder (falling back cleanly if unavailable).

---

## Installation

> **Important**: Always test in a **fresh, isolated Foundry VTT v14 world**. Never change the system ID of an active legacy campaign in place, and back up your Foundry User Data directory before migrating.

### Option A: Foundry Manifest URL (Recommended)
- **Core System (Foundry VTT v14, verified `14.360`)**: In Foundry `Game Systems` → `Install System`, paste:
  ```text
  https://github.com/w923239725/PF1-Reborn-v14/releases/latest/download/system.json
  ```
- **Legacy Read-Only Migration Exporter (Optional, Foundry VTT `13.351` + PF1 `11.11` copies only)**: In `Add-on Modules` → `Install Module`, paste:
  ```text
  https://github.com/w923239725/PF1-Reborn-v14/releases/latest/download/module.json
  ```

### Option B: Manual Offline ZIP Install
1. Stop your target Foundry instance.
2. Extract `pf1-reborn.zip` into your v14 User Data `Data/systems/` directory so `Data/systems/pf1-reborn/system.json` exists.
3. *(Optional, for v13 migration)* Extract `pf1-reborn-export.zip` into your v13 User Data `Data/modules/` directory so `Data/modules/pf1-reborn-export/module.json` exists.
4. Restart Foundry and create a new v14 world using **PF1 Reborn**.

---

## Quick Start

### Step 1: Initial World Setup
1. Open **System Settings** and **designate one online GM** responsible for automated ledger commits (keep only one active GM committing client at a time).
2. Choose the world's settlement mode (**Chat Card Confirmation** by default, or **Full Auto**). Each player and GM can select a theme and content language independently. Turn off **Combat dock** (`nativeHUD`) to play from the sheet.

### Step 2: Build Characters, Import Monsters & Run Combat
- **Audit Sheet** checks an owned character. The designated GM can **Audit Party** in Actors. Filter character creation, level-up and sheet searches by prerequisites, or expand a dependency chain. World checks default to warnings; strict mode is optional.
- **Characters**: Click **Create Level 1 Character** in the Actors sidebar for derived characters, or freely drag and drop races, classes, traits, skill branches, feats, gear, and spells from `Reborn · Character & Gear`, `Reborn · Spells`, and `Reborn · Size`. Prerequisite conflicts can be overridden by the designated GM with an audit reason.
- **Monsters**: Click **Import NPC Statblock** in the Actors sidebar, paste an English or Chinese statblock, review highlighted fields, and drop the generated single-page compact NPC onto the canvas.
- **Combat**: Add tokens to an encounter, roll initiative, and click **Enable Encounter Action Bar** in the Combat Tracker. Target enemies and trigger attacks, spells, consumables, or tactical toggles from the bottom HUD, character sheet, or action bar; every committed action can be undone in reverse order.

### Step 3: Import Community Translations (Optional)
1. As the designated GM, open the Compendium sidebar and click **Integrate Translation Pack**, then select a community Babele `.json` or `.zip` archive and target language code.
2. Review match counts, sanitization notices, and missing keys before merging. You can export the cleaned bundle or share it across worlds via **Cross-World Presets**.

### Step 4: Migrate Legacy Worlds or Offline World / Adventure Packs (Optional)
- **Path 1: Live Foundry `13.351` + PF1 `11.11` World (Recommended for live derived stats)**
  1. In an isolated copy of the legacy world, enable `PF1 Reborn · Migration Export` (`v1.4.8`), click **Export ZIP** in the Actors sidebar, and pick **Mode A** or **Mode B**. Whispers require secondary confirmation and **plaintext source ZIPs must never be shared**.
  2. In a blank v14 world, click **Import adventure** in the Actors sidebar, run preflight checks, import in batches, and review the reconciliation report (standard media checksums work over LAN HTTP; whisper archive encryption/unlock still requires HTTPS or `localhost`).
- **Path 2: Offline Worlds & `Adventure` Module Packs (Foundry v9–v14)**
  1. **FVTT v9–v10 NeDB (`.db`)**: Drag a stopped-world backup `.zip` directly into v14's **Import adventure** wizard and run **Preflight Only** first.
  2. **FVTT v11–v14 LevelDB Worlds or `Adventure` Packs**: Run the offline converter from the repository root (pass `--media` or `--copy-media` only for assets you have rights to move):
     ```bash
     npm run convert:world -- "/path/to/source.zip" -o "/path/to/transfer.zip" --media
     npm run convert:world -- "/path/to/source-directory" -o "/path/to/no-media.zip"
     npm run convert:world -- "/path/to/backup/Data/worlds/example" -o "/path/to/transfer.zip" --copy-media "/path/to/new/Data"
     ```
     Then import `transfer.zip` via **Import adventure**. Check missing PF1 derived values and complete foreign placeholder stats by hand or via SBC before combat. See [`docs/p9-world-import-cli.md`](docs/p9-world-import-cli.md) for full details.

---

## Optional External Integration: `foundry-mcp-bridge` Adapter

[`integrations/foundry-mcp-bridge/`](integrations/foundry-mcp-bridge/README.md) provides a standalone, checksum-verified, reversible installer for `foundry-mcp-bridge` `0.8.4`:
- **Never bundled over third-party modules**: Maintained separately via Node.js `check` / `install` / `restore` commands on an isolated copy.
- **Strict Permission & Approval Boundaries**: All 6 routes (`get-character`, `search-character-items`, `get-character-entity`, `list-creatures-by-criteria`, `search-compendium`, `use-item`) read and request strictly through `game.system.api.v1`; `use-item` only queues a pending GM request and never bypasses GM approval.

See [`integrations/foundry-mcp-bridge/README.md`](integrations/foundry-mcp-bridge/README.md) for usage and compatibility notes.

---

## Building from Source (Developers)

Requires **Node.js `>= 22.12`** and the `zip` CLI tool:

```bash
npm ci
npm run validate:content   # Validate all 1,304 catalog items, AoN fingerprints & PI gate
npm test                   # Run the full automated test suite
npm run convert:world -- "/path/to/source.zip" -o "/path/to/transfer.zip"  # Optional offline v9–v14 converter
npm run package            # Validate, typecheck, build both packages, test & create dist/*.zip
```

Build outputs are written to `dist/pf1-reborn.zip` (v14 core system) and `dist/pf1-reborn-export.zip` (v13 read-only exporter).

---

## Known Limitations

- **Designated Online GM**: Automated multiplayer ledger commits and player request approvals require one designated online GM; manual rolls and permissioned edits remain available when no GM is online.
- **Honest Automation Tiers**: All 623 CRB spells and 176 feats are cataloged, with subjective illusions, full polymorph replacements, freeform shaping, and complex area selections kept at L3 (Record) or L4 (GM Adjudication) rather than faking automation.
- **Viewport & Platform Scope**: The bottom HUD targets desktop browsers (verified at `1440×900` and `1024×768`); mobile/touch layouts are not guaranteed. All third-party integrations provide native fallbacks when not installed.
- See the [v9–v14 import matrix](docs/p9-matrix-acceptance.md), [roadmap](ROADMAP.md) and [release notes](RELEASE_NOTES_v1.4.8.md) for tested paths and limitations.

---

## Licensing & Compliance

- **Software Source Code, Styles, Templates & Original UI Assets**: Licensed under **GNU General Public License v3.0 or later (`GPL-3.0-or-later`)** — see [`LICENSE`](LICENSE).
- **Mechanical Game Data (Open Game Content)**: Structured Pathfinder 1e mechanical rules data in compendiums and catalogs is distributed under the **Open Game License Version 1.0a** — see [`OGL-1.0a.txt`](OGL-1.0a.txt) (including full Section 15 Copyright Notices, Product Identity exclusions, and the Paizo Community Use Policy notice).
- **Third-Party Runtime Dependencies**: Packaged automatically in `THIRD-PARTY.txt` inside release ZIPs (`fflate`, `zod`, `@noble/hashes`, `parse5`, and `entities` for the core system; `fflate`, `zod`, and `@noble/hashes` for the exporter).
