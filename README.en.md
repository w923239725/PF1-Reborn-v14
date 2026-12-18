# PF1 Reborn · v1.5+ book expansions

[简体中文](README.md) · **English** · [v1.5.12 search and item sheets](docs/releases/RELEASE_NOTES_v1.5.12.md)

**The v1.5.0 Full Rules Baseline has been released. Work now proceeds book by book in v1.5+.** PF1 Reborn is an independent Pathfinder 1e system for Foundry VTT v14. No third-party module is required. “Full Rules Baseline” covers rules and features through P17C-2, not automatic resolution of every spell, feat or ruling.

| What do you need? | Start here |
|---|---|
| Players & GMs: build a character or run a game | [Installation](#installation) · [Quick start](#quick-start) · [Player & GM guide](docs/USER_GUIDE.en.md) · [中文手册](docs/USER_GUIDE.md) |
| GMs: migrate a world or adventure | [Choose an import path](#migration-and-review) · [Offline CLI guide](docs/p9-world-import-cli.md) · [Import matrix](docs/archive/p9-matrix-acceptance.md) |
| Quick reference & development | [Feature index](docs/FEATURE_INDEX.md) · [Modding guide](docs/MODDING.en.md) · [中文开发手册](docs/MODDING.md) · [Sample content pack](integrations/pf1-reborn-sample-pack/README.md) |
| Roadmap & review records | [Roadmap](ROADMAP.md) · [Review ledger](docs/review-ledger.md) · [Milestone archive](docs/archive/) · [Past release notes](docs/releases/) |

## Installation

Back up your user data and start in a **fresh, isolated v14 world**. Never change a live campaign's system ID in place. The system manifest lists Foundry `14.360` as verified.

**Manual installation:** Once you have the corresponding ZIPs, stop Foundry and extract them so the manifests appear at the paths below, without an extra directory level. Restart Foundry and create a world using **PF1 Reborn**.

| Package | Expected manifest after extraction |
|---|---|
| `pf1-reborn.zip` (v14 system) | `Data/systems/pf1-reborn/system.json` |
| `pf1-reborn-apg.zip` (optional, system 1.5.2 or later) | `Data/modules/pf1-reborn-apg/module.json` |
| `pf1-reborn-creatures-core.zip` (optional; enable in the v14 world) | `Data/modules/pf1-reborn-creatures-core/module.json` |
| `pf1-reborn-export.zip` (optional; isolated legacy copy only) | `Data/modules/pf1-reborn-export/module.json` |

**Installing a public release:** Paste the [system manifest URL](https://github.com/w923239725/PF1-Reborn-v14/releases/latest/download/system.json) into **Game Systems → Install System**. For the legacy exporter, use **Add-on Modules → Install Module** and the [module manifest URL](https://github.com/w923239725/PF1-Reborn-v14/releases/latest/download/module.json). `latest` points to a published release and may not include expansions in development.

## Quick start

1. **GM setup:** Designate one online full GM in World Settings to handle approvals and multiplayer writes. Combat defaults to **Confirm in chat**; automatic resolution is optional. The default sheet has ten tabs. Each player can choose layout, palette, shape and density independently and turn off the combat dock.
2. **Build and review:** Start with **Actors → Create level 1 character**, or drag in compendium entries. Preview ability scores, skill points, feats and spells when leveling up. Choose milestones or XP. Players can audit their own sheets; the GM can review the party. Hover over or focus a value for its breakdown. Imported totals don't acquire invented sources.
3. **Prepare:** Open the GM Prep Toolkit in Scenes to preview encounters, pair stairs or portals, or align a grid. Paste an English or Chinese NPC statblock and review missing fields before creation. Bind hazards to Regions and distribute coins and gear from loot containers.
4. **Fight:** Add tokens to combat, roll initiative and check that turn tracking is on. Select targets and use the sheet, dock or custom action bars to attack, cast or use items. Review hits, damage reduction, resistances and saves in chat. The GM adjudicates uncertain cases.
5. **Before ending combat**, resolve open entries and undo eligible actions from newest to oldest if necessary. Only full GMs can access the **last 20 archived encounter reports**. These are for review and handoff; **you cannot undo actions after combat ends**.

| Default shortcut | Action |
|---|---|
| `Ctrl+Space` | Search accessible entries in either language. Open details or drag results to a compatible sheet or action bar. |
| `Alt+B` | Open Party Economy Manager. Select attending characters and a party stash before handling distribution, group purchases, commissions or loads. |
| `Alt+C` / `Alt+L` / `Alt+E` | Open current sheet / toggle action bar lock / end current turn |

**Multiplayer writes** use a restricted ledger in two phases. The designated GM validates and reserves the operation, then writes and reads back each change before closing the entry. If a step fails, the system can reverse verified changes. Receipts allow interrupted undo to resume. If a conflict appears, compare current values with the ledger rather than resubmitting. Without the designated GM online, manual rolls and edits remain subject to normal permissions.

## Rules and content

The built-in catalog has **1,304 entries in seven categories, including retained extras**: 7 races, 12 classes (11 core classes and a Magus template), 41 traits, 92 skills and specialties, 176 feats, 320 equipment entries and 656 spells. Four additional size buffs bring the three compendiums to **1,308 documents**.

| Spell scope | Spells | Class/level bindings | L1 Auto | L2 Assist | L3 Record | L4 Manual |
|---|---:|---:|---:|---:|---:|---:|
| Entire catalog, including 33 extras | 656 | 1,542 | 50 | 362 | 111 | 133 |
| Core Rulebook (CRB) subset | 623 | 1,455 | 44 | 337 | 109 | 133 |

A spell can appear on several class lists at different levels. Automatic mode doesn't turn L3 or L4 into automatic rulings. The summoning and transformation workbench handles modeled effects. The **173 OGL creatures** come from the separate, optional **Core Creatures** module, not the system or the seven-category catalog.

- **Sources and languages:** GMs can restrict books, packs or individual entries and document exceptions. In Compendiums, use **Integrate Translation Pack** to preview and merge Babele `.json` or `.zip` files. Translations affect display, not mechanics.
- **At the table:** Use daily buff presets, item identification, settlement shops, crafting, party checks, injury tracking and camping. Chronicle is off by default. Speech recording requires separate opt-ins. Review exports before sharing and keep full backups GM-only.

## Migration and review

| Source | Recommended path |
|---|---|
| A working Foundry `13.351` + PF1 `11.11` world | Enable the read-only exporter on an **isolated copy**. Export a ZIP from Actors to capture live derived values. |
| Small v9–v10 NeDB ZIP from a stopped world | Open the ZIP directly in the v14 import wizard for preflight. |
| v11–v14 LevelDB world or Adventure pack | Convert a complete offline backup with the [CLI](docs/p9-world-import-cli.md), e.g. `npm run convert:world -- source.zip -o transfer.zip`. |

1. **Choose how to move media.** Mode A provides structure and a manifest; copy files manually at their original relative paths. Mode B bundles eligible media, up to 30 MiB per file and 85 MiB per volume. For offline conversion use `--media`, or `--copy-media` on Linux with an extracted backup. Only move assets you have permission to use.
2. **Preflight before writing.** In a blank v14 world open **Actors → Import adventure**. Select all volumes from one export in order, main ZIP first. Review mappings and conflicts, try a small batch, then reconcile the report, maps, references, HP and Hit Dice (HD). Reaching 100% doesn't mean every write succeeded.
3. **Check missing data.** Cross-system imports bring over supported scenes, tokens, journals and other adventure material. They neither translate foreign combat stats nor run old macros or Region behaviors. Match PF1 NPCs or complete placeholders. Offline PF1 data can also lack derived values. Confirm HD before resting a manually entered character.

**Privacy:** If you opt into exporting whispers and blind rolls, the source ZIP contains plaintext. The target's private archive requires HTTPS or `localhost` and a passphrase of at least 12 characters. Keep migration packages, media manifests and full reports private.

**Evidence:** The [import matrix](docs/archive/p9-matrix-acceptance.md) covers **12 synthetic worlds** across six input formats, Foundry v9–v14. Real data passed for five generations. The real v12 sample was rejected because its database manifests were incomplete; it does not count as a success.

## Building from source

Use Node.js `>=22.12` and the `zip` CLI. From the repository root, run `npm ci`, then `npm run package` to validate, build, test and package the system, exporter and standalone modules under `dist/`. For catalog checks alone, use `npm run validate:content` and `npm run validate:creatures`. For extensions, start with `game.system.api.v1` in the [modding guide](docs/MODDING.en.md).

## Feedback and licensing

[GitHub Issues](https://github.com/w923239725/PF1-Reborn-v14/issues) · [Tencent Docs feedback form (QQ login, no GitHub account required)](https://docs.qq.com/smartsheet/form/bcRABHWtnxwz%2Ft00i2h%2Fv97z9U?tab=t00i2h). Include versions, reproduction steps and a redacted account of what happened.

Source code, styles, templates and original UI assets use [GPL-3.0-or-later](LICENSE). Mechanical data designated as Open Game Content uses the [Open Game License v1.0a](OGL-1.0a.txt). See Section 15, the Product Identity exclusions and the Paizo Community Use Policy notice. This independent, non-commercial project is not published, endorsed or specifically approved by Paizo. The system and exporter include runtime dependency notices in `THIRD-PARTY.txt`.
