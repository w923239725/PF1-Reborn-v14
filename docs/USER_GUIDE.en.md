# PF1 Reborn (`v1.4.8`) Step-by-Step User & GM Guide

[简体中文](USER_GUIDE.md) | **English**

> This handbook is for **non-programmers, new GMs, and tabletop players** using **`v1.4.8`**. **No third-party modules are required.**
> Have feedback or a bug report? Open **[GitHub Issues](https://github.com/w923239725/PF1-Reborn-v14/issues)** or use the **[Tencent Docs Feedback Form (QQ login, no GitHub account required)](https://docs.qq.com/smartsheet/form/bcRABHWtnxwz%2Ft00i2h%2Fv97z9U?tab=t00i2h)**.

---

## Table of Contents

1. [5-Minute Quick Start (3 Mandatory First-Run Steps)](#1-5-minute-quick-start-3-mandatory-first-run-steps)
2. [Character Creation, Sheets & Compact NPC Sheets](#2-character-creation-sheets--compact-npc-sheets)
3. [Full Combat Workflow & the Bottom Combat Dock (HUD)](#3-full-combat-workflow--the-bottom-combat-dock-hud)
4. [Spellcasting, Metamagic, Size Scaling & Consumables](#4-spellcasting-metamagic-size-scaling--consumables)
5. [GM Prep Toolkit (SBC / Workbench / Random Encounters / Paired Portals / Grid Align)](#5-gm-prep-toolkit-sbc--workbench--random-encounters--paired-portals--grid-align)
6. [Magic Crafting, Shops, Loot Splitting & World Time / Rest](#6-magic-crafting-shops-loot-splitting--world-time--rest)
   - [Chronicle](#64-chronicle)
   - [Daily buffs and identification](#65-daily-buffs-and-identification)
7. [Sourcebooks & Content Governance (Book Toggles & Ban List)](#7-sourcebooks--content-governance-book-toggles--ban-list)
8. [Multi-Language Support (No External Babele Mod Needed)](#8-multi-language-support-no-external-babele-mod-needed)
9. [Migrating Legacy Worlds & Cross-System Adventure Packs (v9–v14)](#9-migrating-legacy-worlds--cross-system-adventure-packs-v9v14)
10. [Cross-World Preset Sync & Troubleshooting FAQ](#10-cross-world-preset-sync--troubleshooting-faq)
11. [Appendix: GM vs. Player Roles & One-Click Undo Cheat Sheet](#11-appendix-gm-vs-player-roles--one-click-undo-cheat-sheet)

---

## 1. 5-Minute Quick Start (3 Mandatory First-Run Steps)

> **Safety First**: Always create a **fresh, isolated Foundry VTT v14 test world** for PF1 Reborn. Never change the system ID of an existing legacy campaign in place.

### Step 1: Install the System
- **Recommended (Foundry Manifest URL)**: In Foundry v14 Setup, open **Game Systems → Install System**, paste the URL below into the bottom field, and install:
  ```text
  https://github.com/w923239725/PF1-Reborn-v14/releases/latest/download/system.json
  ```
- **Offline ZIP Install**: Stop Foundry, extract `pf1-reborn.zip` into your v14 User Data `Data/systems/` directory (verify `Data/systems/pf1-reborn/system.json` exists), restart Foundry, and create a new **PF1 Reborn** world.

### Step 2: Designate Your Approving Online GM (Critical!)
1. Log in as GM and open **Game Settings → Configure Settings → PF1 Reborn**.
2. Set the world setting **“Lab: designated approving GM”** (internal key `labGM`) to **your active GM user** and save.
3. Reload the browser (`F5`). All designated-GM sidebar tools (character wizard, importers, GM prep, governance, world clock, ledger recovery) will now appear.
   > **Why is this required?** Having a single designated committing GM prevents duplicate HP/gold writes across multiple GM tabs or co-GMs. Keep only one active tab for that GM account during play.

### Step 3: Pick Your Resolution Mode & Personal Theme
- **World Combat Resolution (GM sets once for the table)**: In System Settings, configure **“World combat resolution”**:
  - **“Confirm in chat”** *(default, recommended)*: Rolls create a reviewable chat proposal first so the GM can override individual hits before clicking **Apply damage / effects**.
  - **“Automatic resolution”**: Deterministic actions commit immediately for faster play; you can toggle modes mid-combat and undo in both modes.
- **Per-Client Preferences (each player & GM sets independently)**:
  - **“Interface theme”**: Switch seamlessly among three original themes — **Gilded fantasy** *(default compact dashboard)*, **Classic** *(minimal compact dashboard)*, and **Classic PF1 Parchment** (`legacy` — warm parchment aesthetic with a 7-tab PC sheet and a quick header theme switcher for veteran PF1 players transitioning from legacy sheets).
  - **“Show native combat bar”** (`nativeHUD`): Toggles the docked bottom **Combat dock** (on by default; turn it off anytime if you prefer playing exclusively from the character sheet).
  - **“Confirmation workflow”**: **Manual · step by step** / **Assisted · combine inputs, keep review** *(default)* / **Automatic · live preview and explicit commit**.

---

## 2. Character Creation, Sheets & Compact NPC Sheets

### 2.1 Creating, Leveling & Reverting Built Characters (Designated GM)
1. Open the **Actors** sidebar and click **“Create level 1 character”**.
2. Enter a name, ancestry, starting class, and **pre-ancestry** ability scores (first hit die is maximized automatically), assign class skills (marked with `★`) and level-1 feats, and confirm.
3. To level up later, open the sheet → expand **“Build & statistics”** → click **“Gain a level”**. Pick the class, enter the hit die roll, and allocate skill ranks and feats.
4. Toggle **Only show qualified choices**, or select a gray entry and expand **Prerequisite chain**. Searches launched from a character sheet support the same filter. The **Prerequisite checks** world setting defaults to a warning. Strict mode requires the designated GM to give a reason for unmet objective requirements. Conditions requiring judgment are advisory. Players still request additions through the GM.
5. Need to roll back a level? Click **“Undo last level”** (also reverts synced animal companions). If HP, spellbooks, rest, or overrides were edited afterward, the system guards against overwriting newer data.

**Sheet audits:** Select **Audit Sheet** on a visible character you own. Red indicates an objective problem, yellow a reminder or manual check, and green counts passed categories. **Locate** opens the relevant item or sheet section. The designated GM can open **Audit Party** in Actors, drill down and select **Mark reviewed** or **Grant exception** with a private reason. Use **Revoke** to reopen an issue. Reviews never alter statistics or lift a book ban.

Exceptions apply only to the original character. Review copies and unbound 1.4.0 receipts again. Undoing a level never restores a subsequently revoked grant. Strict mode checks reactivated entries against the final state of the batch: you can enable qualified Dodge and Mobility together, but cannot disable a required Dodge while enabling Mobility. Add items needing an exception individually. Custom feats without registered prerequisites receive a manual reminder.

### 2.2 Sheet Sections & Free Drag-and-Drop
- **Overview & Three Theme Layouts**:
  - Under **Gilded fantasy** / **Classic**, the sheet opens with key combat stats, size, quick attacks, and tactical toggles; **“Buffs”, “Spells”, “Equipment”, and “Feats & abilities”** load lazily (20 rows per page) so Level 20 characters stay fast.
  - Under **Classic PF1 Parchment (`legacy`)**, the PC sheet organizes the same controls into **7 familiar tabs** (**Summary / Combat / Inventory / Spellbook / Features / Skills / Buffs & rules**, with Left/Right/`Home`/`End` keyboard navigation). Edit HP and save under **Summary → Full form**, and switch back to any theme losslessly via the header dropdown without losing unsaved edits.
- **Race, Pools, Traits & Skills**: Expand **“Race, pools, traits & skills”** near the top to spend or **Undo last** on daily class resource pools (bardic performance, rage, lay on hands, etc.), toggle traits by category, or add Craft / Perform / Profession / Knowledge specialties.
- **Drag and Drop from Built-in Packs**: Open the **Compendiums** sidebar and drag entries straight onto a character sheet:
  - `Reborn · Character & Gear` (races, classes, traits, skill branches, feats, weapons, armor, supplies, and iconic magic items)
  - `Reborn · Spells` (all 623 CRB spells + 33 supplemental spells)
  - `Reborn · Size` (*Enlarge Person*, *Reduce Person*, and 4 helper size buffs)
  - **Player Drops**: When a player drags a compendium item onto their own sheet, it sends a private approval request to the designated GM rather than writing directly.
- **Equipment & Slot Rules**: In **“Equipment”**, click **“Equip / Unequip”** or **“Edit gear”**. Encumbrance (Light / Medium / Heavy / Overloaded), max Dex, and armor check penalties update automatically; ring slots cap at 2 and other worn slots at 1, with same-type bonuses taking the highest value.

### 2.3 Manual GM Overrides & No-Code House Rules (Rule Elements)
- **Single-Field Overrides**: On a built character sheet, click **“GM override”**, pick **“Adjust”** (delta) or **“Fixed”** (replaces total), and enter a reason. Overridden fields display `*`; click **“Restore automatic totals”** anytime to reset.
- **Declarative Rule Elements (Zero Scripting)**:
  - **World-Wide Rules**: Open **Items sidebar → “World rules” → “Add rule”** to pick a condition (Always / Armored or shielded / Below base HP maximum / Bow profile), rule type (Fixed / Adjust / Replace ability / Conditional combat bonus / Grant status / Suppress status / Named pool maximum), target, and value.
  - **Per-Actor / Item / Buff Rules**: On a sheet, click **“Rule elements”** or **“Item and buff rules”** (or **“Copy to actor”** from world rules to customize per character). Every source supports **“Undo last edit”**.

### 2.4 Compact NPC Combat Sheet vs. Full Sheet
- SBC-imported and combat NPCs default to a **single-page Compact NPC Sheet** putting HP, AC, saves, multi-attack buttons, special abilities/SLAs, and quick condition toggles on one screen.
- Click **“Full sheet”** in the top bar whenever you need to edit base stats or advanced fields, then click **“Compact combat”** to return.

---

## 3. Full Combat Workflow & the Bottom Combat Dock (HUD)

### 3.1 Starting Combat & Enabling the Action Bar
1. Make sure each combatant has saved Initiative and Land Speed (derived automatically on built PCs).
2. Add tokens to Foundry's native **Combat Tracker**, roll initiative, and start combat.
3. As designated GM, click **“Enable encounter actions”** at the top of the Combat Tracker.

### 3.2 Navigating the Bottom Combat Dock (HUD)
During an enabled encounter, the **Combat dock** docks above Foundry's macro hotbar (toggle via client setting **“Show native combat bar”**, or click the top handle to **“Collapse combat dock / Expand combat dock”**):

| Area | What It Does |
|---|---|
| **Left Nameplate** | Portrait (click to **Open character sheet**), HP / Temp HP bar, AC & Initiative badges, and active condition/buff/spell duration timers. |
| **5 Action-Economy Indicators** | Color-coded geometric pips for **Standard**, **Move**, **Swift / immediate**, **5-ft step**, and **AoO** (spent actions dim; spending a normal Move does not re-light just because Standard can convert). |
| **Center 4-Tab Bar** | **“Attacks”** (Strike / Full attack / loadout switch), **“Spells”** (by level + Metamagic), **“Items & abilities”** (consumables & quick-craft abilities), and **“Tactics & pools”** (combat switches & class resource pools). Hover or keyboard-focus for a preview; narrow screens auto-paginate (**“Previous page / Next page”**). |
| **Right Turn Controls (GM)** | **“End turn”** (with confirmation), **“Delay”**, **“Ready”**, and **“Undo”**. |

> **Player vs. GM Scope**: On their turn, players can send Strike, standard action, and consumable requests from the HUD for GM approval. Spellcasting, full attacks, class pool debits, tactical toggles, and turn-order changes remain GM-controlled.

### 3.3 Attack Schemes, Full Attacks & Combat Toggles
1. **Multi-Weapon Loadouts**: As designated GM, open a character sheet and click **“Manage attack schemes”** to configure melee/ranged/two-handed/oversized weapons (enter the weapon's own base size and base dice — never pre-bake *Enlarge Person* or tactical toggles). Switch active schemes via **“Switch attack scheme”**, the Combat Tracker (**“Switch scheme”**), or the HUD.
2. **Combat Toggles**: On the combatant's turn, toggle **“Power Attack”, “Deadly Aim”, “Combat Expertise”, or “Fight defensively”** from the sheet, Combat Tracker, or HUD *Tactics & pools* tab. Attack previews update immediately, and active dodge/penalty switches lock until the actor's next turn.
3. **Target & Roll**: Press `T` to target on the canvas, then click **“Strike”** or **“Full attack”**.
4. **Movement, 5-ft Steps & AoOs**: Choose Walk or 5-ft step and set direction and distance. Routes still require approval, but reactions no longer pause movement. Steps skip movement alerts. Record free dragging manually. Move in short segments when the GM needs to adjudicate at the original position; a notice does not roll attacks or rewind tokens.
5. **Charges, Flanking, Cover & Maneuvers**: Click **“Resolve actions and spells”** in the Combat Tracker for **Charge and attack**, **Opportunity attack**, **Heal**, or conditions. The spatial engine automatically flags same-level line of effect, cover (+4 defense), total cover, cross-floor elevation, and difficult terrain.

**Personal controls**: Drag tiles within a tab, hover over a page arrow to cross pages, or reset the tab order. Hover over an attack or spell to preview reach or range locally. The inner circle shows the dead zone. Three reference rings are not a confirmed spell range. Rings do not check enemies or walls and disappear on exit. Settings let you disable previews or enable the optional Fantasy cursor.

Reaction alerts offer Off, a HUD highlight and local chat reminder (default), or a dismissible banner. Alerts require visibility and eligibility and do not create public messages. The designated GM can bind a style and color on schemes, spells, abilities and consumables. Use Spellbook effects for spells without separate items. Optional `jb2a.` keys reference assets supplied by compatible modules; no assets are bundled. Turning off `fx` never changes resolution.

### 3.4 Grapple, Invisibility, Delay & Ready
- **Relations & Invisibility**: In the Combat Tracker, click **“Relations and invisibility”** to bind **Grapple / Release**, apply **Invisible / Greater invisibility / End invisibility**, or mark **Observer sees subject** (attacking while ordinarily invisible prompts confirmation before breaking invisibility).
- **Delay & Ready**: Click **“Delay and ready”**:
  - **Delay**: Choose **“Delay until after another turn”** before acting.
  - **Ready**: Enter a trigger condition (spends a Standard action). When triggered, click **“Resolve ready before current turn”**, take one Standard action, then click **“Resume interrupted turn”**.

### 3.5 Post-Roll Overrides, Step-by-Step Full Attacks & Undo
- **In Chat Confirmation Mode**:
  - Expand any hit and click **“Override”** to adjust the attack die, confirm die, hit adjustment (including confirmation), extra morale source (highest only), precision/critical immunity, net damage, or mark ignored — **preserving original rolls without mutating the actor sheet**.
  - On-hit free trip attacks expose **“Free trip on hit (GM verifies eligibility)”** right inside the chat card without spending extra actions.
  - Multi-attacks let you click **“Apply damage / effects”** all at once or **“Apply next strike”** one hit at a time.
- **Undo Anytime**: Click **“Undo application”** on the chat card, **“Undo last resolution”** in the Combat Tracker, or **“Undo”** on the HUD to reverse HP, temp HP, spell slots, conditions, and actions in reverse order.
- **After Combat**: Click **“After combat” → “Save report and end”** to archive a read-only GM journal snapshot before ending the encounter (ending locks further undo).

---

## 4. Spellcasting, Metamagic, Size Scaling & Consumables

### 4.1 Configuring Spellbooks & Slots
1. Open a character sheet → expand **“Spells”** → click **“Spellbook and preparation”**, then choose class and spell level.
2. **Prepared Casters** (Wizards first check spells inscribed in their book; Clerics/Druids/Paladins/Rangers prepare directly): Enter daily copies up to capacity; domain/specialist restricted slots are chosen separately.
3. **Spontaneous Casters** (Bards / Sorcerers): Check known spells; slots are shared per level.
4. Once a slot of a level is spent, that level locks until daily rest refreshes it (0-level cantrips never lock).

### 4.2 Casting, Metamagic & Native Region Auras
- **Cast**: Click **“Cast spell”** from the HUD *Spells* tab, sheet, or Combat Tracker, pick the spell (multi-class casters see separate rows per class level & DC), and select targets.
  - **L1 (Auto)** and **L2 (Assist)** spells handle touch rolls, SR checks, saves (with auto-applied conditions on failed saves), and energy resistance/immunity. **L3 (Record)** and **L4 (Manual)** spells spend slots and emit cards for GM adjudication.
- **4 Metamagic Families (Extend / Empower / Maximize / Quicken)**:
  - **Prepared casters**: Prepare the metamagic variant in the **higher slot level** you pay for.
  - **Spontaneous casters**: Pick the metamagic variant at cast time (spends the higher slot while keeping base spell DC).
- **Native Region Auras**: For aura/area spells paired with a v14 `Region`, check **“Use region members instead of selection”**; leaving the region removes only that source.

### 4.3 Size Scaling & Oversized Weapons
- Drag *Enlarge Person*, *Reduce Person*, or any of the 4 helper buffs from the **`Reborn · Size`** pack (disabled by default).
- Toggle the buff in the sheet's **“Buffs”** section (or cast the spell) to automatically update attack/AC, CMB/CMD, weapon damage dice steps (e.g. `1d8 → 2d6 → 3d6`), reach, and space. Keep oversized weapons configured at their own base size in the attack scheme so wielder size changes stack cleanly.

### 4.4 Potions, Scrolls & Wands (Consumables)
1. On the actor's turn, click **“Use consumable”** from the HUD *Items & abilities* tab, sheet, or Combat Tracker and pick a carried item with remaining quantity/charges.
2. Players send a request; the designated GM reviews target, class list, or UMD DC before approving — deducting only item quantity or wand charges (**never** character spell slots).
3. Click **“Undo consumable”** in the Combat Tracker to reverse charges, quantity, and effects cleanly.

---

## 5. GM Prep Toolkit (SBC / Workbench / Random Encounters / Paired Portals / Grid Align)

> All tools below are visible only to the **designated online GM**. You can toggle **“GM preparation toolkit”** or **“Enable GM statblock importer (SBC)”** in World Settings.

### 5.1 Bilingual SBC NPC Statblock Importer
1. Open **Actors sidebar → “Import NPC statblock”**.
2. Paste one English or Chinese statblock (actor name on line 1; optional stable Source ID prevents duplicate imports).
3. Review amber-highlighted rows (Text vs. Base estimate) and edit the rightmost **Save** column (**HP and normal AC are required**; resolve ambiguous spell/feat matches or pick Skip).
4. Check the review box and click **“Create a separate NPC”** to build a combat-ready Compact NPC sheet with multi-attacks, DR, resistances, and SLAs. Re-importing the same source never overwrites an existing edited NPC.

### 5.2 Quick-Craft Action Workbench
1. Click **“Action workshop”** from a character sheet or Combat Tracker (or **“Workbench”** on a Compact NPC sheet).
2. Pick a template (weapon, breath weapon, SLA, ability, etc.), set name, dice, save type & DC, half-on-save, and **“Effect / failed save”** conditions & durations.
3. Save to attach directly to the actor — ready to trigger from the sheet or HUD *Items & abilities* tab with full undo.

### 5.3 Deferred-Commit Random Encounter Generator
1. Open **Scenes sidebar → expand “GM prep” → click “Encounter”**.
2. Choose a map or folder (clones the map by default; if reusing, pick an inactive scene), select party PCs (**“Remember default party”**), filter/add enemies (automatically excludes banned entries & disabled sourcebooks), and use **“Random map”**, **“Randomize / replace roster”**, or **“Reroll quantities and loot”**.
3. The panel calculates party APL, total XP, AoN difficulty tier (Easy / Average / Challenging / Hard / Epic), and per-encounter treasure — **writing zero documents to the world** while you tweak or **“Save new preset”**.
4. Click **“Generate this previewed encounter”** to deploy the scene, tokens, loot chest, darkness, difficult terrain, and Combat Tracker in one batch (auto-rolling NPC initiatives while leaving PC initiatives blank).
5. After combat, split treasure from the chest's full sheet, end combat, then open **Scenes sidebar → “GM prep” → “Clear / undo”** to remove the temporary combat, tokens, remaining chest, and cloned scene (**loot already given to players is never taken back**).

### 5.4 One-Click Paired Stairs & Cross-Scene Portals
1. Open **Scenes sidebar → “GM prep” → “Paired passage”**.
2. Pick endpoints (**same scene, different levels = Stairs**; **different scenes = Portals**), enter `(X, Y)` column/row from top-left `(0, 0)` plus trigger Width/Height, and confirm trigger coordinates and wall-safe adjacent landing squares to create both linked native `Region`s at once.
3. Stepping into either trigger moves the token beside the opposite trigger (step back in to return). Remove both cleanly via **“Clear / undo”**.
   > To mark difficult terrain or configure an already-drawn native `Region`, use **Scenes sidebar → “Stairs, portals and terrain”**.

### 5.5 Interactive Square Grid Calibrator (`3×3` / `5×5`)
- **Three Entry Points**: **Scenes sidebar → “GM prep” → “Align grid”**, the **“Align grid”** button in any square-grid Scene Configuration footer, or **“网格标定 / Grid”** inside Migration Preflight.
- **How to Use**:
  1. Choose a measurement box (`3×3`, `5×5`, or `Custom N × M`) and drag across grid intersections on the map preview.
  2. Fine-tune with arrow keys (1 px, or `Shift + Arrow` for 5 px) while reading the live computed spacing.
  3. For fractional spacing (e.g., `50.4 px`), check **“Scale map dimensions to remove cumulative spacing rounding error”** (adjusts scene dimensions only; source image file is untouched). If walls, lights, or tokens already exist, check **“Also translate existing walls, lights, and tokens”**.
  4. Click **“Apply”**; revert anytime via **“GM prep” → “Clear / undo”**.

---

## 6. Magic Crafting, Shops, Loot Splitting & World Time / Rest

### 6.1 Magic Crafting, Upgrades & Crafting Queue
1. On a character sheet, open **“Other tools & management”** (or the commerce bar) and click **“Craft or upgrade”**.
2. Choose **New item** (enter full masterwork base price & specs) or pick an unequipped **Existing product or priced masterwork base** — always enter **final target values** (not increments) so upgrade price differences calculate accurately.
3. Review the quote and click **“Schedule and prepay”** to debit funds and reserve physical bases.
4. During downtime, open **“Crafting queue”** → **“Record today's work”** (8-hour blocks, 2 hours for short recipes; supports **Pause / Resume / Cancel and review refund**), then enter the **Final check total** to finish the item.
   > **Mistake Recovery**: Cancelling after work starts keeps the base but forfeits invested supplies/gold/slots. To undo an accidental click instead, use **Actors sidebar → “Ledger and recovery”**.

### 6.2 Native Shops & Even Loot Splitting

**Virtual shops — no inventory setup required**

1. The designated GM chooses **Actors → Create Virtual Shop**. Small Town starts with a 1,000 gp base value and a 5,000 gp buyback limit per order. Choose the settlement before editing those two values. Set categories, guaranteed availability, price and caster level caps, and percentages. Add up to 12 special offers by name, total quantity and optional unit price.
2. Open your PC sheet → **Town market** (Inventory on parchment). Search in English or Chinese, filter by category or price, and click a name for read-only details. Each page has at most 12 listings. Mundane goods are guaranteed by default. Other goods within the base value require an inquiry: a d100 result of 75 or less by default (adjustable **1–99%**), or a GM decision. The whole party shares the result. Saving settings expires pending requests without rerolling. **Manage Virtual Shops → Refresh stock cycle** clears inquiries without replenishing limited stock.
3. Choose **Buy** or **Sell**, enter a quantity and confirm. The designated GM approves the whisper before goods or funds change hands. Default buyback is 50%, or 100% for goods the GM marks as gems or trade goods on the item sheet. Unit prices round up on purchases and down on buybacks to whole copper pieces. Unequip or release reserved goods first. Wands trade individually and pay out by charges left. **Actors → Ledger and recovery** reverses transactions newest first.

Native trade becomes quote-only when the economy is off or external trade takes over. Disabled or banned sources are excluded. Devices use the cheapest permitted class recipe. Open shelves update when content packs register or unload. Unpriced does not mean free. Towns cannot receive transfers or direct inventory edits; use physical shops below to track both sides.

**Physical shops and loot:**
- **Set Up a Shop or Loot Chest (Designated GM)**: Create an NPC with no player owners, open its sheet → **“Set shop or loot”** → pick **Shop** (set positive copper unit prices and grant customers native Observer permission) or **Loot**, then manage stock via **“Inventory and prices”** and **“Wallet”**.
- **Player Shopping**: Players open their own sheet → **“Shop”**, pick items, and click **“Confirm purchase”** to send a private request; the designated GM clicks **“Review purchase”** in chat for anti-oversell atomic settlement.
- **Loot Splitting & Transfers**: On a Loot NPC sheet, click **“Split loot”** and select party members to split unequipped stacks and coins evenly (remainders stay in the chest). Use **“Give or sell”** for individual transfers, gifts, sales, or cash-only payments.

### 6.3 World Time Advancement, Daily Rest, Summons & Companions
- **Advance World Time**: Open **Actors sidebar → “Advance world time”**, pick a quick jump (`+1 round` to `+1 day`) or **“Set time / rewind”**.
  - Check **only** the linked tasks you want to run: **Expire timed effects**, **Clean up summons timed in seconds**, **Advance crafting queues** (pauses automatically before spell debits or final checks), and **Confirm rest and recover selected heroes**. Leaving all unchecked moves only the clock; **rewinding changes only the clock and never reverts history or refunds**.
- **Timed Effects**: Click **“Timed effects”** on an actor sheet to register out-of-combat second-based buffs or conditions.
- **Manual Daily Rest**: In a built PC's growth section, click **“Complete rest”** (does not advance world time; enforces a 24-hour guard against double resting).
- **Animal Companions & Summons**: Eligible built PCs click **“Animal companion”** to create a linked Wolf actor that levels/reverts in sync. Click **“Summon”** to place an independent token from a non-player NPC template timed in rounds or seconds (expiry removes only that token).

---

### 6.4 Chronicle

**Upgrading from 1.4.5? Review copies already shared.** Restricted speech may have been marked public. Old automatic records lack the original visibility markup and are now kept in the GM view only. Manual chapters and notes keep their visibility. Copy reviewed excerpts to a new public note if needed.

1. **Start**: The designated online full GM opens **Journals → Chronicle**, checks the master switch and desired categories, and saves capture settings. Capture starts off and never backfills old events. Combat, travel, time/rest, defeats/loot, trade and crafting are separate switches.
2. **Dialogue and chapters**: Obtain consent first. **Recording all GM messages includes whispers sent by the designated GM**; these are private. Player dialogue is a separate opt-in for IC and `/me` with an actor, not OOC or rolls. Select chapter or note, enter text, choose privacy, then add the entry. Manual entries, browsing and backups remain available with capture off.
3. **Share**: Filter by game seconds or days, local date/time and one or more chapters. Blank means unrestricted. Ranges include endpoints; filters intersect. Choose Public or GM, detailed actions or battle summary, then Markdown, plain text, JSON or CSV. Load and preview before downloading. Combat uses semantic outcomes, and undo removes linked entries. Public mode omits private entries but cannot detect spoilers in intentionally public dialogue. Review before sharing.

**Deletion cannot be undone.** Download the complete GM backup and verify it was saved before deleting the previewed selection and confirming again. Public mode never deletes private rows. A summary deletes its selected source entries. Any change to the timeline, even outside the filter, requires a new preview before downloading or deleting. Backups include whispers and internal references; never share them with players or third-party services. Cross-world presets copy switches, not history. If a recording is unconfirmed, reconnect and preview again in the same client to check the correction; do not replay a settled transaction or roll.

### 6.5 Daily buffs and identification

1. **Prepare**: Outside combat, open **Actors → Daily buffs**, name a preset and add casts. Choose an owned built caster, a slot/wand/scroll, a spell and recipients. Choose an energy for Resist Energy. Presets stay on this device for this world and user.
2. **Run**: Review costs, targets, caster levels and durations. A player request needs approval by the designated GM in whispers. Each target costs one cast; cantrips do not spend slots. Overlap warnings do not waive costs. Freedom of Movement, Death Ward and See Invisibility are timers for GM adjudication. Include expired effects when advancing time.
3. **Undo**: The GM can undo the latest batch from Daily buffs or use Ledger and recovery in reverse order. If resources were manually edited, inspect the receipt instead of replaying an uncertain order.

**Identification**: Start from a private GM world item. Choose **Issue unidentified copy**, a recipient, appearance and DC. The public item contains no true price, artwork, effects or recipe. It cannot be equipped, sold, crafted with or consumed until revealed. Existing unequipped items can also be concealed; this cannot retract prior disclosures.

The owner chooses **Attempt identification**. This sends a request without dice. **The designated GM's client rolls once per sealed item, recipient and game day.** Reopening the sheet, retrying and undoing a reveal do not grant another roll. The GM can still choose **Reveal item** directly.

Only the GM sees the skill, DC and verdict. Spellcraft requires training; mundane goods use Appraise. The starting magic DC is 15 plus item caster level, editable by the GM. Automatic resolution reveals successful checks. **Undo identification** appears on the item only when its reveal is the latest outstanding ledger entry. **Keep the private ledger**: it holds the original data and check history.

## 7. Sourcebooks & Content Governance (Book Toggles & Ban List)

Want a Core-Rulebook-only campaign or to ban *Leadership* with a visible house-rule note?

1. **Open Governance (Designated GM)**: Go to **Compendiums sidebar → “Content governance”**.
2. **Configure Restrictions** (4 tabs: **Books / Packs / Content / Existing restrictions**):
   - **Disable Books or Packs**: On **Books** or **Packs**, check **“Disable”** (e.g., disable APG) and click **“Confirm and save”**.
   - **Ban Individual Entries**: On **Content**, search by English/Chinese name or ID (or enter a manual `contentId` for custom world creatures), click **“Add ban”**, optionally add a **Public reason** *(no secrets or spoilers)*, and click **“Confirm and save”**.
   - **Lift Restrictions**: Open **Existing restrictions** → **“Remove ban”** or **“Clear disabled”**, then save.
3. **Player Experience & GM Single Exceptions**:
   - Players still see **greyed-out** restricted entries with source and ban reasons in compendiums, rankings, and spellbooks, but cannot add, learn, prepare, or craft them.
   - Characters keep any historical items they already owned (flagged with a notice).
   - To grant a one-off exception, the **designated GM** drags/levels/prepares the entry directly and enters an exception reason (stored on that document only; never synced in world presets).
4. **Pluggable External Content Packs**: Future sourcebook packs or homebrew data modules follow the zero-script sample template in [`integrations/pf1-reborn-sample-pack/README.md`](../integrations/pf1-reborn-sample-pack/README.md). Enabling a pack hooks straight into governance; disabling or uninstalling preserves already-imported world documents.

---

## 8. Multi-Language Support (No External Babele Mod Needed)

PF1 Reborn ships with built-in English & Chinese UI plus a **native multi-language integrator** — no external Babele module required:

1. **Choose Per-Client Content Language (Each Player & GM)**:
   - Open **Compendiums sidebar → “Content language”**, pick a language code (blank follows Foundry's UI language), and click **“Apply”**. This changes only compendium/item display text on your client without altering Foundry's core UI language.
2. **Import Community Babele Packs (Designated GM)**:
   - Open **Compendiums sidebar → “Integrate translations”**, select a community Babele `.json` or `.zip` pack, and specify the target language code (e.g., `cn`, `zh-TW`, `ja`).
   - Click **“Preview”** to inspect match counts, HTML sanitization, and missing keys, then **“Merge”** (updates display names/descriptions only; mechanical stats are never touched).
   - You can optionally export the cleaned bundle. Re-importing a newer community pack refreshes incrementally, and existing translations survive PF1 Reborn system upgrades via stable `contentId` keys.

---

## 9. Migrating Legacy Worlds & Cross-System Adventure Packs (v9–v14)

> **Golden Rule**: Always export from an **isolated stopped copy** of the legacy world, always import into a **blank v14 test world**, and back up your target `Data/` folder first.

### Path A: Live Foundry `13.351` + PF1 `11.11` World (Recommended for Live Derived Stats)
1. **Install the Exporter on v13**: In Foundry `13.351`, go to **Add-on Modules → Install Module** and paste:
   ```text
   https://github.com/w923239725/PF1-Reborn-v14/releases/latest/download/module.json
   ```
2. **Export from an Isolated Copy**: Enable **`PF1 Reborn · Migration Export`** (`v1.4.8`), then click **“导出 PF1 迁移包 / Export ZIP”** in the **Actors** sidebar (or Settings sidebar):
   - Pick **Entire world** or **Selection**.
   - **Pick Media Mode**:
     - **Mode A (Recommended for large servers)**: Outputs a lightweight structure ZIP + media checklist (`-media.txt`); manually copy authorized files to their original relative paths under target `Data/` *(allow multiple downloads in your browser)*.
     - **Mode B (All-in-one for smaller worlds)**: Bundles avatars, tokens, and media directly in the ZIP (up to 30 MiB per file / 85 MiB total), with any overflow listed in the checklist.
   - Whispers/blind rolls require explicit secondary confirmation (**plaintext source ZIPs must never be shared**).
3. **Import into a Blank v14 World**:
   - Designate your approving GM first, then open **Actors sidebar → “导入 PF1 / 跨系统团本 · Import adventure”** and drop the `.zip`.
   - Start with **Preflight Only** to inspect name conflicts, broken links, and optional **“网格标定 / Grid”** calibration.
   - Run full or batched imports (you can click **“Pause After Current”** and resume later with the same ZIP and mapping — already-imported entries are skipped, never overwritten).
   - Whisper archives require a new 12+ character passphrase at import time (never stored) and are read later via **Actors sidebar → “受限历史 / GM archive”**.
4. **Categorized Media Storage & Smart FilePicker Defaults**:
   - Mode B bundled assets and offline `--copy-media` assets are SHA-256 deduplicated into `Data/pf1-reborn-media/{actors,tokens,scenes,items,journals,audio}/`.
   - Opening Foundry's native FilePicker on empty/default actor portraits, prototype tokens, items, or scene backgrounds automatically opens the matching category folder (falling back cleanly if unavailable).
   > *Note*: Standard data and media checksums work over LAN HTTP; whisper archive encryption/unlock still requires HTTPS or `localhost`.

### Path B: Offline Cross-Version Worlds & Cross-System `Adventure` Packs (Foundry `v9–v14`: PF1, PF2e, 5e, 3.5e, etc.)
- **Cross-System Adventure Mode**: When importing a world or `Adventure` pack from **PF2e, D&D 5e, 3.5e**, or another system, check **“Confirm adventure-only import”** in preflight to transfer scenes, levels, walls/doors, lights, tiles, static Regions, tokens, journals, roll tables, playlists, and media losslessly. Foreign creatures can be matched by name to existing PF1 world/compendium NPCs (creating a local copy) or imported as clear placeholder sheets; **foreign combat stats, macros, and Region scripts are never activated**.
- **Hex & Gridless Map Strategy**: Row/column hex and gridless scenes keep their original grid by default. For tactical PF1 combat, choose **“Convert to 5 ft squares · align after import”** per scene and launch the grid calibrator right from the import audit report.
- **FVTT v9–v10 NeDB (`.db` text files)**: Drag and drop a stopped-world `.zip` straight into v14's **Actors sidebar → “导入 PF1 / 跨系统团本 · Import adventure”** wizard.
- **FVTT v11–v14 LevelDB Worlds & `Adventure` Module Packs**: With Node.js `>= 22.12`, run `npm ci` once in the repository root, then convert offline (pass `--core-version <9–14>` if source metadata omits the Foundry version):
  ```bash
  # Structure only (no media bundled)
  npm run convert:world -- "/path/to/source-directory" -o "/path/to/transfer.zip"

  # Bundle authorized media inside the transfer ZIP
  npm run convert:world -- "/path/to/source.zip" -o "/path/to/transfer.zip" --media

  # Large backups (Linux with /proc): copy & deduplicate only referenced media into target Data/pf1-reborn-media/
  npm run convert:world -- "/backup/Data/worlds/my-world" -o "/transfer/world.zip" --copy-media "/new-v14/Data"
  ```
  Import the resulting `transfer.zip` via v14's **Import adventure** wizard. See [`docs/p9-world-import-cli.md`](p9-world-import-cli.md) and [`docs/p9-matrix-acceptance.md`](p9-matrix-acceptance.md) for full details and the 25-pair v9–v14 test matrix.
  > **Offline HP Reminder**: Raw databases do not contain legacy runtime-derived Max HP or combat totals. Missing values appear as `?` in preflight — confirm them (or use SBC for foreign placeholders) before running combat.

---

## 10. Cross-World Preset Sync & Troubleshooting FAQ

### 10.1 Cross-World Preset Sync (Designated GM)
Open **Compendiums sidebar → “World presets”**:
- **Same Server**: Click **“Save shared preset”** in your source world (choose scope: **System world settings / This client’s preferences / World rules / Translation overrides**; third-party modules are opt-in), then click **“Sync shared preset”** in the target world, review the diff, and click **“Apply selected changes”**.
- **Across Machines**: Use **“Export JSON”** and **“Import JSON”**.
- **One-Click Rollback**: Click **“Roll back last sync”** from the same device, world, and GM to restore the prior state. *(Shared preset folders are not secret storage; world-specific IDs and document exception reasons are excluded automatically.)*

### 10.2 Troubleshooting FAQ

| Problem | Cause & Quick Fix |
|---|---|
| **I'm the GM, but buttons like “Create level 1 character”, “GM prep”, or “Content governance” are missing!** | **Almost always an unset designated GM!** Open **System Settings → PF1 Reborn → “Lab: designated approving GM”**, select your GM user, save, and press `F5`. If a specific tool is still hidden, check its World Setting toggle (e.g., *GM preparation toolkit*, *SBC*, *Magic crafting*). |
| **Error: “An incomplete transaction needs recovery” or “Incomplete action” blocks edits/combat.** | Likely a disconnect or reload mid-write. Pause table actions and reload:<br>• **Shop / loot / crafting**: Designated GM opens **Actors sidebar → “Ledger and recovery”** → **“Undo or recover last active entry”**.<br>• **Combat**: Click **“Recover interrupted action”** in the Combat Tracker to reverse or close after manual verification. |
| **Where did my Bottom Combat Dock (HUD) go?** | Check: (1) it isn't collapsed (**“Expand combat dock”** handle at bottom center); (2) client setting **“Show native combat bar”** is enabled; (3) outside combat, select a token you can observe; (4) in combat, the GM clicked **“Enable encounter actions”** in the Combat Tracker. |
| **Player clicks Attack, Shop, or drags an item, and nothing changes immediately.** | By design, players only submit intents. Have the **designated online GM** click **“Record action”**, **“Review request”**, or **“Review purchase”** on the private whisper card in chat. |
| **Imported legacy actors or maps show default/missing artwork.** | (1) Ensure you exported with `pf1-reborn-export` **`v1.4.8`**; (2) for **Mode A**, copy files listed in `-media.txt` to their original relative paths under target `Data/` and reload (`F5`, no re-import needed); (3) check **Failed entries** and **Data media to copy or check** in the import report. |
| **Imported scenes don't appear in the top navigation bar.** | Check the import notice: if none had navigation enabled, right-click the scene in the **Scenes** sidebar → Configure → enable Navigation. |
| **“Complete rest” says less than 24 hours have passed.** | Double-rest guard. Use **Actors sidebar → “Advance world time”** (`+1 day`, optionally checking *Confirm rest and recover selected heroes*). |

---

## 11. Appendix: GM vs. Player Roles & One-Click Undo Cheat Sheet

### 11.1 GM vs. Player Permission Summary

| Task | Player | Designated Online GM |
|---|---|---|
| Theme, Combat Dock toggle, Content Language | ✅ Per-client | ✅ Per-client |
| Search compendiums & rankings, read greyed-out restricted items & ban reasons | ✅ (secret actors hidden) | ✅ Full visibility |
| Standard attack, actions, carried consumables, shop orders, compendium drops | ✅ Queues request for GM | ✅ Resolves & commits |
| Post-roll overrides, spell/metamagic/full-attack commit, toggles, Delay/Ready, End turn | ❌ Read-only preview | ✅ Full control |
| Character wizard/leveling/exceptions, overrides/house rules, GM prep, governance, clock, migration, preset sync | ❌ Hidden / protected | ✅ Exclusive access |

### 11.2 One-Click Undo Cheat Sheet

| What Went Wrong | Where to Undo (Reverse Order) |
|---|---|
| **Wrong damage, spell cast, or condition applied** | Chat card **“Undo application”** · Combat Tracker **“Undo last resolution”** · HUD **“Undo”** |
| **Accidental potion / scroll / wand use** | Combat Tracker **“Undo consumable”** |
| **Wrong action pip recorded (Standard / Move / Step)** | Combat Tracker **“Undo last action record (not position)”** |
| **Accidental class pool spend (performance / rage / etc.)** | Sheet *Race, pools, traits & skills* → **“Undo last”** beside the pool |
| **Mistake during level-up** | Sheet *Build & statistics* → **“Undo last level”** |
| **Bad house rule or GM override** | Rule Elements dialog **“Undo last edit”** · GM Override **“Restore automatic totals”** |
| **Accidental shop sale, loot split, or crafting schedule** | **Actors sidebar → “Ledger and recovery” → “Undo or recover last active entry”** *(do not use Queue Cancel to undo a misclick)* |
| **Unwanted random encounter, paired portal, or grid align** | **Scenes sidebar → “GM prep” → “Clear / undo”** → pick the batch |
| **Accidental stairs/portal crossing** | **Scenes sidebar → “Stairs, portals and terrain” → “Undo or recover last crossing”** |
| **Unwanted cross-world preset sync** | **Compendiums sidebar → “World presets” → “Roll back last sync”** |
