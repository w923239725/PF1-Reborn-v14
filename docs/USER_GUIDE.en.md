# PF1 Reborn v1.5.0 Full Rules Baseline Candidate · Player & GM Guide

[简体中文](USER_GUIDE.md) | **English**

> For Foundry VTT v14, through P17. **No third-party modules are required for basic play.** The rules baseline does not mean every effect is automatic. Follow the card prompts for GM rulings.
>
> [Release notes](../RELEASE_NOTES_v1.5.0.md) · [Feature index](FEATURE_INDEX.md) · [Modding guide](MODDING.en.md) · [Offline migration](p9-world-import-cli.md)
>
> Have feedback or a bug report? Open **[GitHub Issues](https://github.com/w923239725/PF1-Reborn-v14/issues)** or use the **[Tencent Docs Feedback Form (QQ login, no GitHub account required)](https://docs.qq.com/smartsheet/form/bcRABHWtnxwz%2Ft00i2h%2Fv97z9U?tab=t00i2h)**.

---

## Table of Contents

1. [Setup, appearance and shortcuts](#start)
2. [Characters, advancement and audits](#characters) · [Manual sheets and stat breakdowns](#manual)
3. [Combat, HUD and action bars](#combat) · [Reports, recovery and handoff](#handoff) · [Survival and defenses](#defenses)
4. [Spells, metamagic and consumables](#magic) · [Summons, forms and followers](#forms)
5. [GM prep, maps, hazards and loot containers](#prep)
6. [Crafting, trade, loot and time](#downtime) · [Chronicle](#chronicle) · [Daily buffs and identification](#routine) · [Party Economy Manager, roll calls and camp](#party)
7. [Books and governance](#books)
8. [Languages, global search and character spell library](#search)
9. [Legacy worlds, cross-system adventures and multi-volume imports](#migration)
10. [World presets and troubleshooting](#help)
11. [Permissions and undo reference](#reference)

---

<a id="start"></a>

## 1. Quick Start

> **Safety First**: Always create a **fresh, isolated Foundry VTT v14 test world** for PF1 Reborn. Never change the system ID of an existing legacy campaign in place.

### Step 1: Install the System
- **Online**: In Foundry v14 Setup, open **Game Systems → Install System** and paste this URL. `latest` tracks the latest stable release, not necessarily the candidate. For a candidate, check the version and use its matching release files.
  ```text
  https://github.com/w923239725/PF1-Reborn-v14/releases/latest/download/system.json
  ```
- **Offline ZIP Install**: Stop Foundry, extract `pf1-reborn.zip` into your v14 User Data `Data/systems/` directory (verify `Data/systems/pf1-reborn/system.json` exists), restart Foundry, and create a new **PF1 Reborn** world.

### Step 2: Designate Your Approving Online GM (Critical!)
1. Log in as GM and open **Game Settings → Configure Settings → PF1 Reborn**.
2. Set **Designated approving GM (one GM window at a time)** (`labGM`) to yourself and save. Throughout this guide, “designated GM” means this **online full GM**, not an Assistant GM. Keep only one GM window writing at a time. [Reconcile before handing over](#handoff).
3. If sidebar tools have not refreshed, save drafts and reload (`F5`). Right-click an actor in Actors to configure ownership. Grant **Owner** for control, **Observer** for viewing. Never grant players access to the restricted ledger. For a first session, [create a PC](#characters), [mark attendance](#party), then [try a round and undo an action](#combat).

### Step 3: Pick Your Resolution Mode & Personal Theme
Full GMs can open **Game Settings → PF1 quick setup**. It may open automatically in a new world. Theme and content language are local; settlement, encumbrance and automatic tracking of new encounters affect the table. Skip and reopen later if needed. This does not designate the GM.

- **World Combat Resolution (GM sets once for the table)**: In System Settings, configure **“World combat resolution”**:
  - **“Confirm in chat”** *(default, recommended)*: Rolls create a reviewable chat proposal first so the GM can override individual hits before clicking **Apply damage / effects**.
  - **“Automatic resolution”**: The designated GM’s personal confirmation workflow must also be Automatic for eligible combat cards to apply directly. Uncertain visibility, eligibility or outcomes still need review. Handle reversals before ending combat in either mode.
- **Per-Client Preferences (each player & GM sets independently)**:
  - **Sheet → Appearance**: Choose layout, palette, shape and density independently. Parchment, Fantasy, Classic, Slate Blue and Emerald Grove work with any layout. The custom palette has a contrast warning and a reset button. The old `legacy` setting maps to Classic PF1 with parchment colors.
  - **“Combat dock”** (`nativeHUD`): On by default; turn it off if you prefer the sheet. You can also select 90%, 100%, 115% or 130% UI scale, high contrast and glossary tooltips.
  - **“Confirmation workflow”**: **Manual · step by step** / **Assisted · combine inputs, keep review** *(default)* / **Automatic · live preview and explicit commit**.

**Default keys**: `Alt+C` opens the visible current actor’s sheet or a selected token’s sheet; `Alt+E` ends or requests the end of your turn; `Alt+L` locks/unlocks action bars; `Alt+B` opens Party Economy Manager; `Ctrl+Space` searches. Shortcuts ignore text entry and composition. Rebind conflicts in Foundry keybindings. **Reset PF1 client preferences** clears local shortcuts, layouts and remapped keys, not world settings.

---

<a id="characters"></a>

## 2. Character Creation, Sheets & Compact NPC Sheets

### 2.1 Creating, Leveling & Reverting Built Characters (Designated GM)
1. Open the **Actors** sidebar and click **“Create level 1 character”**.
2. Enter a name, ancestry, starting class, and **pre-ancestry** ability scores (first hit die is maximized automatically), assign class skills (marked with `★`) and level-1 feats, and confirm.
3. To level up later, open the sheet → expand **“Build & statistics”** → click **“Gain a level”**. Pick the class, enter the hit die roll, and allocate skill ranks and feats.
4. Toggle **Only show qualified choices**, or select a gray entry and expand **Prerequisite chain**. Searches launched from a character sheet support the same filter. The **Prerequisite checks** world setting defaults to a warning. Strict mode requires the designated GM to give a reason for unmet objective requirements. Conditions requiring judgment are advisory. Players still request additions through the GM.
5. Need to roll back a level? Click **“Undo last level”** (also reverts synced animal companions). If HP, spellbooks, rest, or overrides were edited afterward, the system guards against overwriting newer data.

**Advancement wizard:** Work through Hero & class, HP & abilities, Skills, Feats & class, and New spells. Pick eligible favored class bonuses (HP or skill ranks), ability increases and class options. Filter by class skills or prior ranks; enter only new ranks. Switching steps keeps the draft; discarding it on close loses all choices. Check live totals, remaining points and older manual attacks flagged by a Strength change, then **Review & save**. Adding a spell does not prepare it for today.

**XP:** The **Advancement** world setting defaults to Milestones (XP hidden, not erased). With Fast, Medium or Slow XP, the designated GM selects attendance in [Party Economy Manager](#party), then opens **Actors → Award / undo XP** and previews the CR-based split. Remainders are discarded. Reaching the threshold prompts leveling, not automatic advancement. Manual sheets without level history have no next-level estimate. If the award is still the latest active ledger entry, choose **Undo instead**. This is separate from undoing a level.

**Sheet audits:** Select **Audit Sheet** on a visible character you own. Red indicates an objective problem, yellow a reminder or manual check, and green counts passed categories. **Locate** opens the relevant item or sheet section. The designated GM can open **Audit Party** in Actors, check attendance, drill down and select **Mark reviewed** or **Grant exception** with a private reason. Use **Revoke** to reopen an issue. Reviewed issues stay red; only an exception waives that issue. Neither changes statistics or lifts a book ban.

Exceptions apply only to the original character. Review copies and unbound 1.4.0 receipts again. Undoing a level never restores a subsequently revoked grant. Strict mode checks reactivated entries against the final state of the batch: you can enable qualified Dodge and Mobility together, but cannot disable a required Dodge while enabling Mobility. Add items needing an exception individually. Custom feats without registered prerequisites receive a manual reminder.

### 2.2 Sheet Sections & Free Drag-and-Drop
- **Sheet**: Classic has ten tabs: Summary, Attributes, Combat, Inventory, Features, Skills, Spells, Buffs, Biography and Notes. The dashboard uses the same widgets in one scrolling view. Use **Customize widgets & fields** to hide, reorder or reset elements for this layout on your client. Existing editors remain under **Forms & tools**.
  - **Health**: Enter `+5` / `-3` for changes or `8` / `=-2` for absolute values. Focus and scroll to step; press Enter or leave the field to submit. The world's direct, approval or GM-only policy still applies. Save Biography and Notes explicitly.
  - **Actions**: Spend class pools in Features, add specialties in Skills and pick a class and circle in Spells. Inventory supports categories, coin exchange, container assignment and dropping packs. Exploration stances affect local test rolls only.
- **Race, Pools, Traits & Skills**: Expand **“Race, pools, traits & skills”** near the top to spend or **Undo last** on daily class resource pools (bardic performance, rage, lay on hands, etc.), toggle traits by category, or add Craft / Perform / Profession / Knowledge specialties.
- **Built-in packs**: The **1,304 catalog entries across seven categories include retained expansions**: races, classes, traits, skill branches, feats, gear and spells. This is not a count of pack documents. Drag entries from the three built-in packs in **Compendiums**:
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

<a id="manual"></a>

### 2.5 Manual sheets and stat breakdowns

To keep printed totals, use Foundry’s **Actors → Create Actor → Character** instead of the level-1 wizard, or choose the manual option during migration. Use a built character for class-based progression. Start on the original sheet, not an unlinked token.

1. The designated GM checks current, maximum and temporary HP, AC, initiative, speed, saves and attacks on the full form. After migration, also compare nonlethal damage, abilities, base attack bonus (BAB) and maneuvers. Don’t equip armor or permanent magic gear again if already included. In **Manage attack schemes**, manual base to-hit excludes enhancement and is separate from BAB. Don’t add Strength automatically if already included in flat damage.
2. Select **Edit** on a skill to enter its original total without system temporary modifiers, ranks and class status. Use **+ Branch** for specialties such as Knowledge. Blank means unknown, not zero. Unknown totals and trained-only skills with zero or unknown ranks cannot roll directly. The owner’s `d20` check whispers only to that user; it neither replaces party rolls nor spends one-shot combat bonuses.
3. Out of combat the designated GM should **Verify Hit Dice (HD, 1–100)**. Blank falls back only to reliable imported data. Unverified HD blocks recovery from the sheet, world clock and camp. Separately confirm **CL** on the full form and capacity, known and prepared spells by class and circle in **Spellbook and preparation**. CL is not HD.
4. Hover over supported stats to see the baseline, adjustments and total. An unreconciled difference or undisclosed source is not an extra bonus. On an edit conflict, keep a copy of the draft and compare the latest sheet before saving.

---

<a id="combat"></a>

## 3. Full Combat Workflow & the Bottom Combat Dock (HUD)

### 3.1 Starting Combat & Enabling the Action Bar
1. Make sure each combatant has saved Initiative and Land Speed (derived automatically on built PCs).
2. Add tokens to Foundry's native **Combat Tracker**, roll initiative, and start combat.
3. New encounters start tracking automatically by default with the designated GM online. Explicitly disabled encounters stay disabled. If needed, use **Enable turn tracking** in the tracker or HUD, or **Enable encounter actions** in the tracker. If nobody is designated, a full GM can choose **Assign myself & enable tracking**. Try a single-level map with 5-ft squares first.

### 3.2 Navigating the Bottom Combat Dock (HUD)
During a tracked encounter, the **Combat dock** sits above Foundry's macro hotbar. Toggle it in client settings or use the **Collapse combat dock / Expand combat dock** handle.

| Area | What It Does |
|---|---|
| **Left Nameplate** | Portrait (click to **Open character sheet**), HP / Temp HP bar, AC & Initiative badges, and active condition/buff/spell duration timers. |
| **5 Action-Economy Indicators** | Color-coded geometric pips for **Standard**, **Move**, **Swift / immediate**, **5-ft step**, and **AoO** (spent actions dim; spending a normal Move does not re-light just because Standard can convert). |
| **Center 4-Tab Bar** | **“Attacks”** (Strike / Full attack / loadout switch), **“Spells”** (by level + Metamagic), **“Items & abilities”** (consumables & quick-craft abilities), and **“Tactics & pools”** (combat switches & class resource pools). Hover or keyboard-focus for a preview; narrow screens auto-paginate (**“Previous page / Next page”**). |
| **Right Turn Controls** | Players can request End turn, Delay or Ready. The designated GM can execute, resume an interrupted turn or undo. |

> **Player turns:** On the turn of a visible linked PC, eligible follower or system-issued summon you own, use the sheet or HUD to request a strike, full attack, weapon switch, tactical toggle, spell, ability, pool spend or consumable. Target visible combatants first. The designated GM’s client checks ownership, turn and targets. Review whispers or chat proposals as prompted. When both users choose automatic workflows, eligible attacks, spells and abilities can skip some prompts. Players never write the ledger directly. Requests expire on turn or GM changes.

**Action bars are separate from the dock.** Open **Action bars → Manage action bars** to add up to 12. Unlock to move by the title or resize by the lower corner. Set scale in the manager. Drag attacks, spells or abilities from **Action bar shortcuts** on your sheet, inventory items or Foundry macros into slots, then lock. Shrinking hides slots without deleting them; **Reset layout** clears shortcuts. If one breaks, check the original and permissions, then drag it again. Shortcuts do not bypass approval.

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
- **Undo**: The GM who applied the action uses **Undo application** on the chat card, **Undo last resolution** in the tracker or **Undo** on the HUD. Start with the latest eligible entry and check HP, temporary HP, slots, conditions and actions. Undoing an attack does not rewind earlier movement. If a target or resource has changed, reconcile first.

<a id="handoff"></a>

### 3.6 Before ending combat, recovery and GM handoff

1. **Reconcile first.** Resolve open cards, remaining strikes and interruptions. Perform reversals now. Then select **Combat Tracker → After combat → Save report and end**. Only the designated online full GM can inspect the **last 20 reports** under **Journals → Archives & GM handoff**. These are audit records, **not permission to undo after combat ends**, and are separate from Chronicle.
2. **Don’t retry blindly after disconnecting.** The restricted ledger uses two stages: reserve first, then write and read back each step. On failure it compensates only for confirmed writes. Uncertain results stop processing and leave a recoverable undo record. Pause the table and compare private receipts, the combat record and actual target values. Use **Recover interrupted action** for combat or **Actors → Ledger and recovery** for transactions. A failed read does not mean an empty ledger.
3. **Stop taking requests before switching GMs.** The outgoing GM checks written, unwritten and unverified steps and pending Chronicle entries, resolves them and closes the old window. The incoming GM verifies again. Reloading can restore the roll history without restoring executable buttons. **Close review draft** discards unapplied steps only; don’t roll or apply the whole sequence again. Before cleaning eligible archived receipts, download and open the private GM JSON backup. Never delete the ledger itself.

<a id="defenses"></a>

### 3.7 Survival, concentration and defenses (designated GM)

- **Sheet → Survival** or **Combat Tracker → Turn health**: Manage nonlethal damage, bleed, stabilization, ability damage/drain, temporary/permanent negative levels, poison and disease. Positive numbers add damage, except that positive HP heals. Set onset, frequency and saves, then handle due checks when prompted. Advancing time does not roll them. Address dying, bleed and intervening saves before camp. Don’t assume full-round actions at 0 HP. Rest does not reverse death.
- **Casting:** Check defensive casting or another concentration trigger and DC. On failure the GM confirms the loss or overrides the ruling. Check the slot before undoing.
- **Target sheet → Defenses**: Review damage reduction (DR), bypass requirements, energy resistance/immunity/vulnerability, concealment and spell resistance. Use the highest applicable DR, not their sum; resolve energy components separately. In **Combat Tracker → Marks & images**, set image count and rounds for the current actor or mark a target for Smite evil, Favored enemy or Bane. Select the right attack profile first; Bane binds only to that profile. The GM checks detailed defenses and adjudication rolls.

---

<a id="magic"></a>

## 4. Spellcasting, Metamagic, Size Scaling & Consumables

### 4.1 Configuring Spellbooks & Slots
1. Open a character sheet → expand **“Spells”** → click **“Spellbook and preparation”**, then choose class and spell level.
2. **Prepared Casters** (Wizards first check spells inscribed in their book; Clerics/Druids/Paladins/Rangers prepare directly): Enter daily copies up to capacity; domain/specialist restricted slots are chosen separately.
3. **Spontaneous Casters** (Bards / Sorcerers): Select known spells in each class's spellbook. Known spells of the same level share daily uses only within that book, never across classes. For example, casting a 1st-level bard spell does not spend a multiclass character's 1st-level sorcerer slot.
4. Once a slot of a level is spent, that level locks until daily rest refreshes it (0-level cantrips never lock).

### 4.2 Casting, Metamagic & Native Region Auras
- **Cast**: Click **“Cast spell”** from the HUD *Spells* tab, sheet, or Combat Tracker, pick the spell (multi-class casters see separate rows per class level & DC), and select targets.
  - **L1 Auto / L2 Assist / L3 Record / L4 Manual** describe automation, not spell circles. The **656** spells break down by L1/L2/L3/L4 as **50/362/111/133**. The **623 CRB** spells account for **44/337/109/133**; the other **33** are retained expansion spells. Follow the card for touch attacks, SR, saves, effects and energy defenses. L2 may assist only some steps. An L3/L4 card or spent slot does not mean the effect has been applied.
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

<a id="forms"></a>

### 4.5 Summons, forms and followers

1. **Optional bestiary:** `pf1-reborn-creatures-core.zip` (separate version `1.1.0`) provides **173 core OGL creatures** outside the system and seven-category catalog. Extract into `Data/modules/` and enable the core creatures module in the world. If a choice is missing, check modules, sourcebooks, alignment and spell eligibility. Candidate tags do not grant companion eligibility.
2. **Sheet → Summons & forms**: Place a linked token on the active map. Have the designated GM set **Alignment**. Prepare a summon or verify wild shape eligibility. Search, star favorites, preview changes and place on highlighted squares. Players can request placement for their own token; only the designated GM writes. `Esc` before confirming the first placement costs nothing. After placement it forfeits only the remaining units. If confirmation is missing, **Check original summon batch**. Use the batch code to locate units or request **Dismiss batch**.
3. **Forms:** Choose a legal footprint containing the original square. Check natural attacks, melded equipment and casting restrictions. For manual size or artwork changes use **Form override** after ruling out conflicting linked tokens. Restoring form, dismissal, expiry or combat end is not undo and does not refund normal costs. Reverse a mistaken cast through its combat event before ending the encounter.
4. **Permanent followers:** Outside combat create an animal companion (wolf or small cat progression) or familiar from a qualifying built PC, or use **Link follower** on a world NPC to choose master and type. Familiars use half the master’s maximum HP. Enter mount and eidolon stats manually. Requesting a link change requires ownership of the follower and relevant masters. Linking and automatic HP sync pause during combat; review afterward.

---

<a id="prep"></a>

## 5. GM Prep Toolkit (SBC / Workbench / Random Encounters / Paired Portals / Grid Align)

> This section focuses on the **designated online GM**. Players can view loot and make requests according to their permissions. Toggle **GM preparation toolkit** or **Enable GM statblock importer (SBC)** in World Settings to hide prep tools.

### 5.1 Bilingual SBC NPC Statblock Importer
1. Open **Actors sidebar → “Import NPC statblock”**.
2. Paste one English or Chinese statblock (actor name on line 1; optional stable Source ID prevents duplicate imports).
3. Review amber-highlighted rows (Text vs. Base estimate) and edit the rightmost **Save** column (**HP and normal AC are required**; resolve ambiguous spell/feat matches or pick Skip).
4. Check the review box and click **Create a separate NPC**. Verify multi-attacks, DR, energy defenses, SR, spell-like uses and poison/disease notes on the compact sheet. Matched spells and feats do not automatically configure slots or effects. Adjudicate unrecognized details manually. Re-importing the same source does not overwrite the old sheet.

### 5.2 Quick-Craft Action Workbench
1. Click **“Action workshop”** from a character sheet or Combat Tracker (or **“Workbench”** on a Compact NPC sheet).
2. Pick a template (weapon, breath weapon, SLA, ability, etc.), set name, dice, save type & DC, half-on-save, and **“Effect / failed save”** conditions & durations.
3. Use either a spell ID or custom damage. Zero uses means unlimited. Manual text disables automatic resolution. Save and trigger from the sheet or HUD *Items & abilities* tab. Undo the latest eligible event from the tracker.

### 5.3 Deferred-Commit Random Encounter Generator
1. Open **Scenes sidebar → expand “GM prep” → click “Encounter”**.
2. Choose a map or folder (clones the map by default; if reusing, pick an inactive scene), select party PCs (**“Remember default party”**), filter/add enemies (automatically excludes banned entries & disabled sourcebooks), and use **“Random map”**, **“Randomize / replace roster”**, or **“Reroll quantities and loot”**.
3. The panel calculates party APL, total XP, AoN difficulty tier (Easy / Average / Challenging / Hard / Epic), and per-encounter treasure. **Preview does not deploy an encounter.** Use **Save new preset** for another session.
4. Click **“Generate this previewed encounter”** to deploy the scene, tokens, loot chest, darkness, difficult terrain, and Combat Tracker in one batch (auto-rolling NPC initiatives while leaving PC initiatives blank).
5. Review combat, end it and handle the chest before cleanup. For unchanged temporary batches use **Scenes → GM prep → Clear / undo**. After sweeping loot to the vault, use **Retire encounter** on the chest to preserve proceeds and traceable accounts. Resolve ongoing combat, pending entries and ownership conflicts first; don’t force deletion.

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
  4. Click **Apply**. To revert, review the grid batch under **GM prep → Clear / undo**.

### 5.6 Native Actor types: Hazard and Loot container

- **Actors → Create Actor → Hazard:** On the original sheet the designated GM sets Perception and Disable Device DCs, attack or save, damage and reset. Save and use **Quick formula** to estimate. Trigger against a single target or **Bind / unbind region** on the active map and enable entry triggering. A spell ID does not execute the entire spell. Re-enable non-automatic hazards after use. Undo in the tracker during combat or via **Undo outside combat** on the sheet otherwise. Imported hazards start disabled, manual and unbound.
- **Actors → Create Actor → Loot container:** Save the wallet, add ordinary goods, then **Divide loot** or **Transfer**. Remainders stay in the chest. Equipped, reserved and unidentified goods skip ordinary splits. Chests do not enter initiative. Create a separate, non-temporary container for the vault. Existing NPC shops and chests need no conversion.

---

<a id="downtime"></a>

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
2. Open your PC sheet → **Quick actions → Town shop**. Search in English or Chinese, filter by category or price, and click a name for read-only details. Each page has at most 12 listings. Mundane goods are guaranteed by default. Other goods within the base value require an inquiry: a d100 result of 75 or less by default (adjustable **1–99%**), or a GM decision. The whole party shares the result. Saving settings expires pending requests without rerolling. **Manage Virtual Shops → Refresh stock cycle** clears inquiries without replenishing limited stock.
3. Choose **Buy** or **Sell**, enter a quantity and confirm. The designated GM approves the whisper before goods or funds change hands. Default buyback is 50%, or 100% for goods the GM marks as gems or trade goods on the item sheet. Unit prices round up on purchases and down on buybacks to whole copper pieces. Unequip or release reserved goods first. Wands trade individually and pay out by charges left. **Actors → Ledger and recovery** reverses transactions newest first.

Missing receipt? Open **Pending orders**. Leave the number blank for pending orders or enter the short order number to look up one request. GMs can use **Manage Virtual Shops → Look up pending orders**. Each submission is a new request; change the quantity on one order for multiple units.

Native trade becomes quote-only when the economy is off or external trade takes over. Disabled or banned sources are excluded. Devices use the cheapest permitted class recipe. Open shelves update when content packs register or unload. Unpriced does not mean free. Towns cannot receive transfers or direct inventory edits; use physical shops below to track both sides.

**Physical shops and loot:**
- **Set Up a Shop or Loot Chest (Designated GM)**: Create an NPC with no player owners, open its sheet → **“Set shop or loot”** → pick **Shop** (set positive copper unit prices and grant customers native Observer permission) or **Loot**, then manage stock via **“Inventory and prices”** and **“Wallet”**.
- **Player Shopping**: Players open their own sheet → **Shop**, pick items, and click **Confirm purchase** to send a private request. The designated GM selects **Review purchase** to verify stock and price before delivery. If the result is unclear, [check the ledger](#handoff) before placing another order.
- **Loot Splitting & Transfers**: On a Loot NPC sheet, click **“Split loot”** and select party members to split unequipped stacks and coins evenly (remainders stay in the chest). Use **“Give or sell”** for individual transfers, gifts, sales, or cash-only payments.

### 6.3 World Time Advancement, Daily Rest, Summons & Companions
- **Advance World Time**: Open **Actors sidebar → “Advance world time”**, pick a quick jump (`+1 round` to `+1 day`) or **“Set time / rewind”**.
  - Check **only** the linked tasks you want to run: **Expire timed effects**, **Clean up summons timed in seconds**, **Advance crafting queues** (pauses automatically before spell debits or final checks), and **Confirm rest and recover selected heroes**. Leaving all unchecked moves only the clock; **rewinding changes only the clock and never reverts history or refunds**.
- **Timed Effects**: Click **“Timed effects”** on an actor sheet to register out-of-combat second-based buffs or conditions.
- **Manual Daily Rest**: The designated GM selects **Complete rest** in a built PC’s growth section or on a manual PC with verified HD. This does not advance the world clock. Allow at least 24 hours between recoveries. **Undo manual character rest** restores the relevant character, not the clock or other jobs.
- **Summon timing**: The original **Summon** tool uses a non-player NPC template timed in encounter rounds or world seconds. Clock jumps do not advance initiative. If a seconds-based summon is still in combat, run cleanup again after it leaves. See [Summons & forms](#forms) for batches and companions.

---

<a id="chronicle"></a>

### 6.4 Chronicle

**Upgrading from 1.4.5? Review copies already shared.** Restricted speech may have been marked public. Old automatic records lack the original visibility markup and are now kept in the GM view only. Manual chapters and notes keep their visibility. Copy reviewed excerpts to a new public note if needed.

1. **Start**: The designated online full GM opens **Journals → Chronicle**, checks the master switch and desired categories, and saves capture settings. Capture starts off and never backfills old events. Combat, travel, time/rest, defeats/loot, trade and crafting are separate switches.
2. **Dialogue and chapters**: Obtain consent first. **Recording all GM messages includes whispers sent by the designated GM**; these are private. Player dialogue is a separate opt-in for IC and `/me` with an actor, not OOC or rolls. Select chapter or note, enter text, choose privacy, then add the entry. Manual entries, browsing and backups remain available with capture off.
3. **Share**: Filter by game seconds or days, local date/time and one or more chapters. Blank means unrestricted. Ranges include endpoints; filters intersect. Choose Public or GM, detailed actions or battle summary, then Markdown, plain text, JSON or CSV. Load and preview before downloading. Combat uses semantic outcomes, and undo removes linked entries. Public mode omits private entries but cannot detect spoilers in intentionally public dialogue. Review before sharing.

**Unconfirmed batches are excluded from exports.** Reconnect in the original window and open **Pending review & withdrawals → Refresh review**. Check the original GM, batch and actual writes. If there are no conflicts, **Confirm & write missing entries**. Withdrawn entries stay withdrawn. Do not replay a transaction or roll. World presets exclude capture switches and history.

**Deletion cannot be undone.** Download the complete GM backup and verify it was saved before deleting the previewed selection and confirming again. Public mode never deletes private rows. A summary deletes its selected source entries. Any change to the timeline, even outside the filter, requires a new preview before downloading or deleting. Backups may include whispers and internal references; never share them with players or third-party services.

<a id="routine"></a>

### 6.5 Daily buffs and identification

1. **Prepare**: Outside combat, open **Actors → Daily buffs**, name a preset and add casts. Choose a built PC or eligible attending manual PC you own, a slot/wand/scroll, a spell and recipients. Verify CL and slots for manual casters, and HD for manual recipients of Bear’s Endurance. Eligible followers can also receive buffs. Choose an energy for Resist Energy. Presets stay on this device for this world and user.
2. **Run**: Review costs, targets, caster levels and durations. A player request needs approval by the designated GM in whispers. Each target costs one cast; cantrips do not spend slots. Overlap warnings do not waive costs. Freedom of Movement, Death Ward and See Invisibility are timers for GM adjudication. Include expired effects when advancing time.
3. **Undo**: The GM can undo the latest batch from Daily buffs or use Ledger and recovery in reverse order. If resources were manually edited, inspect the receipt instead of replaying an uncertain order.

**Identification**: Start from a private GM world item. Choose **Issue unidentified copy**, a recipient, appearance and DC. The public item contains no true price, artwork, effects or recipe. It cannot be equipped, sold, crafted with or consumed until revealed. Existing unequipped items can also be concealed; this cannot retract prior disclosures.

In a character inventory or loot container you can observe, choose **Attempt identification** or **Request appraisal** and select a built PC you own as appraiser. The request contains no dice. **The designated GM’s client rolls once per appraiser, sealed item and game day.** Transfers, reloads and undoing a reveal do not grant another roll. The GM can choose **Reveal item** directly. Imported shells without the original private data need manual handling.

Only the GM sees the skill, DC and verdict. Spellcraft requires training; mundane goods use Appraise. The starting magic DC is 15 plus item caster level, editable by the GM. Automatic resolution reveals successful checks. **Undo identification** appears on the item only when its reveal is the latest outstanding ledger entry. **Keep the private ledger**: it holds the original data and check history.

<a id="party"></a>

### 6.6 Party Economy Manager, shared load and camp

1. **Actors → Party Economy Manager** (or `Alt+B`) → **Roster & access**: The designated GM checks attending PCs and picks a permanent, non-secret native loot container as the shared vault. Grant players Observer, not Owner. To delegate management, check the relevant character’s manager access box. The GM can also manage everything without delegates. Check attendance before audits, roll calls, camp and XP awards.
2. **Collect and distribute:** Use **Take now** or **Sweep to vault** from the chest. Ordinary members can **Claim** visible vault goods. Delegates can filter and propose distribution, payments/splits, batch sales, vault orders and commissions (custom wondrous items with maker, recipient and approved price). The designated GM matches the short ID in whispers and selects **Review team order**. Refresh and rebuild stale proposals after stock or access changes. Delegation does not transfer ownership. Only known assets count; unidentified goods show `?`.
3. **Encumbrance & coinage:** Choose Off, Light (default, automatic change) or Strict (physical coins; **Exchange** first if necessary). Assign a whole inventory row or all coins to a PC or mount. Goods stay in the vault. Bag and Base exempt weight without simulating capacity. **Drop** removes only the shared load. In Strict combat, request this on your turn; it costs a move action. **Pick up** before reassigning or reversing entries. Ask the GM about packs left behind.
4. **Actors → Party overview & camp** (designated GM): Review HP, defenses, load, languages and senses. Choose a skill or save and optional DC. Blind rolls default to GM-local results. Public checks require publicly visible characters. The GM can roll or privately invite an online owner to roll. Approve the response within 10 minutes before publishing the total. The DC stays private.
5. **Camp out of combat:** Select resting members separately, set long-term care and watches, then preview eight hours. Address risks in smaller steps or deselect the affected member. Use **Undo last camp** for mistakes. Don’t advance another eight hours or rely on camping to dismiss summons.

<a id="books"></a>

## 7. Sourcebooks & Content Governance (Book Toggles & Ban List)

Want a Core-Rulebook-only campaign or to ban *Leadership* with a visible house-rule note?

1. **Open Governance (Designated GM)**: Go to **Compendiums sidebar → “Content governance”**.
2. **Configure Restrictions** (4 tabs: **Books / Packs / Content / Existing restrictions**):
   - **Disable Books or Packs**: On **Books** or **Packs**, check **“Disable”** (e.g., disable APG) and click **“Confirm and save”**.
   - **Ban Individual Entries**: On **Content**, search by English/Chinese name or ID (or enter a manual `contentId` for custom world creatures), click **“Add ban”**, optionally add a **Public reason** *(no secrets or spoilers)*, and click **“Confirm and save”**.
   - **Lift Restrictions**: Open **Existing restrictions** → **“Remove ban”** or **“Clear disabled”**, then save.
3. **Player Experience & GM Single Exceptions**:
   - Compendiums and rankings show restrictions and public reasons. The new spellbook shows **anonymous placeholders** and counts for restricted or unavailable historical spells, without names or IDs. They cannot be cast or prepared again. Only during **free exploration with preparation unlocked for that circle** can the designated GM confirm removal of that spell’s known, prepared, restricted-slot and metamagic entries there. Spent records remain and no slots are refunded.
   - Characters keep any historical items they already owned (flagged with a notice).
   - To grant a one-off exception, the **designated GM** drags/levels/prepares the entry directly and enters an exception reason (stored on that document only; never synced in world presets).
4. **Optional packs:** Check book and pack switches after enabling trusted content. Compatible packs can offer non-conflicting archetypes when you first take a class, and at most one choice per option pool per level. Disabling a pack does not erase earned features. Audit missing sources and adjudicate unmodeled features manually. See the [modding guide](MODDING.en.md) for content packs, panels, skins and import adapters.

---

<a id="search"></a>

## 8. Languages, global search and character spell library

### Find, create and edit (1.5.12)

Choose **Create hero** in Actors or **Level up** on a built character. Search races, classes, feats and paths with mixed terms such as `矮 dwarf`. Hover for sources, then use the arrow keys and Enter. ✓, ✗ and ? indicate met, missing or reviewable prerequisites; world restrictions still apply. Add a Craft or other specialty in the skill table, then use `+` and `−`. The class skill bonus starts at rank one. Alternative favored class rewards record the selection and count; the GM resolves targets and fractional benefits.

Choose **+ Add item** on Inventory or a group. Add a library entry, customize a base (name, material, enhancement and notes), or start a blank item by category. Set quantity and destination first. Verify splits, gifts and coin exchanges before accepting. A request does not transfer goods. If placement fails after acquisition, move the existing item instead of adding it again.

Click an item name. **Details** edits this copy; **Changes** takes a target, type, formula and reason. **Actions** can store several alternatives; the star marks the active one. Save and reopen to check. Player edits go to the designated GM. Source identity, concealed names, device charges and ledger records are not editable here. Reference notes and custom spell rulings do not replace the rules catalog.

Equip a weapon and find it under **Combat → Add attack**. Click for a per-hit preview or Shift-click to use current settings. Exploration tests do not settle damage. In combat, confirm a stance, grip or ammunition change separately before attacking. Add or prepare spells by circle and add features or buffs from their groups. Preset buffs follow world time; restart expired effects and do not enter the same modifier twice.

PF1 Reborn ships with built-in English & Chinese UI plus a **native multi-language integrator** — no external Babele module required:

1. **Choose Per-Client Content Language (Each Player & GM)**:
   - Open **Compendiums sidebar → “Content language”**, pick a language code (blank follows Foundry's UI language), and click **“Apply”**. This changes only compendium/item display text on your client without altering Foundry's core UI language.
2. **Import Community Babele Packs (Designated GM)**:
   - Open **Compendiums sidebar → “Integrate translations”**, select a community Babele `.json` or `.zip` pack, and specify the target language code (e.g., `cn`, `zh-TW`, `ja`).
   - Click **“Preview”** to inspect match counts, HTML sanitization, and missing keys, then **“Merge”** (updates display names/descriptions only; mechanical stats are never touched).
   - You can optionally export the cleaned bundle. Re-importing a newer community pack refreshes incrementally, and existing translations survive PF1 Reborn system upgrades via stable `contentId` keys.
3. **Quick lookup:** Press `Ctrl+Space` or click **Search and class rankings** in Actors, Items or Compendiums. Try `火球术 (Fireball)`, select with arrow keys and press Enter to open. Filter visible compendiums, world inventory, active scene and shops by type, source and acting character. The client’s **Global search results** setting defaults to 10 (range 5–30). On supported sheets, switch the whole page between English and Chinese next to Close without editing the original.
4. **Search and class rankings on a PC sheet** opens the character spell library. Filter by class, circle, eligibility, circle favorites or the top 30 across circles. **Add to book** neither prepares nor spends a spell. **Add to character card** is separate; players request as prompted. Drag eligible results to a sheet, spell area or action bar. Dropping shop goods on a sheet opens a purchase draft only; you cannot copy another inventory.

---

<a id="migration"></a>

## 9. Migrating Legacy Worlds & Cross-System Adventure Packs (v9–v14)

> **Stop the source before copying and preserve the original.** Start only the isolated copy for live export; keep it stopped for offline conversion. Back up the target `Data/` and try a blank v14 test world first. Keep archives, checklists, full reports and private chat private.

### 9.1 Live: Foundry `13.351` + PF1 `11.11` (preferred for live totals)
1. **Install the Exporter on v13**: In Foundry `13.351`, go to **Add-on Modules → Install Module** and paste:
   ```text
   https://github.com/w923239725/PF1-Reborn-v14/releases/latest/download/module.json
   ```
2. **Export from an isolated copy**: Check and enable the matching **PF1 Reborn · Migration Export** (`v1.5.0`; `latest` may still point at the stable release). Click **导出 PF1 迁移包 / Export ZIP** in Actors or Settings:
   - Pick **Entire world** or **Selection**.
   - **Pick Media Mode**:
     - **Mode A (Recommended for large servers)**: Outputs a lightweight structure ZIP + media checklist (`-media.txt`); manually copy authorized files to their original relative paths under target `Data/` *(allow multiple downloads in your browser)*.
     - **Mode B**: Portraits and tokens come first. Review the estimate, click **Start export**, then download each volume and save the checklist. Allow **30 MiB per media file** and **85 MiB per new ZIP volume**. Additional volumes are automatic; individual files are not split. Built-ins, SVG, oversized, missing or mismatched files are not bundled. Distinguish reference-only, manual and invalid entries on the checklist.
   - Whispers/blind rolls require explicit secondary confirmation (**plaintext source ZIPs must never be shared**).

### 9.2 Offline: v9–v14 worlds and cross-system adventures

- **Cross-system**: For PF2e, D&D 5e, 3.5e and others, verify the source and check **Confirm adventure-only import**. Supported scenes, levels, walls/doors, lights, tiles, static Regions, tokens, journals, roll tables, playlists and media can transfer. Creatures default to placeholders; explicitly match an existing PF1 NPC or copy a permitted compendium template instead. Items are for reference only. **No conversion of foreign combat stats or execution of old macros or Region scripts.**
- **Hex & Gridless Map Strategy**: Row/column hex and gridless scenes keep their original grid by default. For tactical PF1 combat, choose **“Convert to 5 ft squares · align after import”** per scene and launch the grid calibrator right from the import audit report.
- **v9–v10 NeDB**: Drop small text-database source ZIPs (up to 128 MiB) straight into the v14 wizard.
- **v11–v14 LevelDB worlds, `Adventure` modules or larger sources**: With Node.js `>= 22.12`, run `npm ci` once in the matching source repository root. Choose one example and substitute your relative paths. The output file must not exist. If metadata is missing, verify the version before adding, for example, `--core-version 13`.
  ```bash
  # Structure only (no media bundled)
  npm run convert:world -- "source-directory" -o "transfer.zip"

  # Bundle authorized media; split into volumes as needed
  npm run convert:world -- "source.zip" -o "transfer.zip" --media

  # Direct copy: Linux with procfs, extracted source and an existing target Data directory
  npm run convert:world -- "backup/Data/worlds/my-world" -o "transfer.zip" --copy-media "target/Data"
  ```
  See the [offline CLI guide](p9-world-import-cli.md). The [six-generation input matrix](archive/p9-matrix-acceptance.md) covered **12 synthetic worlds across v9–v14**. Real data passed for five generations; the damaged real v12 sample was rejected and is not a success.

### 9.3 Import both routes here

1. **Designated GM → Actors → 导入 PF1 / 跨系统团本 · Import adventure**. Select Standard ZIP. Legacy single archives are limited to **128 MiB**. Live B and offline `--media` can both produce multiple volumes. Select **main ZIP, `-media-part2.zip`, `-media-part3.zip`…** in order, adding files in stages if needed. Use **Clear files** to correct the order. Don’t merge, repack or mix exports. The last part carries checksums. Missing, duplicate, reordered, mixed or damaged volumes block writes. Checksums don’t prove trustworthiness. Use a third-party adapter only with explicit authorization and trust.
2. **预检与映射修复台 / Review:** Explicitly select **仅预检，不写入** (preflight only; all entries are checked by default). Inspect missing abilities, HP, nonlethal damage and skills. Expand **修复映射** to check names, broken links, unlinked tokens and grids. Manual mode keeps totals. For a rebuild, check pre-ancestry scores, class order, Hit Dice, skills and feats. Offline `?` means missing, not zero. Enter current/maximum HP together for manual sheets; leave both blank for a class rebuild. Unidentified items retain only their shells. Use the [manual checklist](#manual) before combat.
3. **Try a small batch:** Select the same volumes again, limit new entries (0 means unlimited) and choose whether to restore bundled media. Pause after the current entry if needed. A pause or failure preserves completed writes. Fix the cause and resume with the same volumes and mapping. Existing imports are skipped, not forcibly overwritten. 100% means processed, not successful. Check failures, references, artwork, flagged values and permissions before signing off.
4. **Privacy:** Ordinary verification works over LAN HTTP. Private chat archives require a secure context such as HTTPS and a new passphrase of at least 12 characters. It is not stored. Unlock later in **Actors → 受限历史 / GM archive**. Offline conversion does not migrate chat.
5. **System settings → Media directories**: Select Data-relative folders or host-configured S3 buckets by use. Bundled media defaults to `Data/pf1-media/`; unclassified maps go to `maps/private/`. Public/private are categories, not access controls. The file picker prefers the relevant folder. Changing settings does not move old files. Offline direct copy still uses `Data/pf1-reborn-media/`. For checklists preserve relative paths and case.

---

<a id="help"></a>

## 10. Cross-World Preset Sync & Troubleshooting FAQ

### 10.1 Cross-World Preset Sync (Designated GM)
Open **Compendiums sidebar → “World presets”**:
- **Same Server**: Click **“Save shared preset”** in your source world (choose scope: **System world settings / This client’s preferences / World rules / Translation overrides**; third-party modules are opt-in), then click **“Sync shared preset”** in the target world, review the diff, and click **“Apply selected changes”**.
- **Across Machines**: Use **“Export JSON”** and **“Import JSON”**.
- **Scope:** XP mode affects the target world. Search limits and other personal settings change only the importing client. Bar layouts can transfer, not actor or macro bindings. Attendance, delegation, ledgers, Chronicle records and speech consent stay behind. Resolve pending entries before switching accounting modes.
- **One-Click Rollback**: Click **“Roll back last sync”** from the same device, world, and GM to restore the prior state. *(Shared preset folders are not secret storage; world-specific IDs and document exception reasons are excluded automatically.)*

### 10.2 Troubleshooting FAQ

| Problem | Cause & Quick Fix |
|---|---|
| **Character creation, prep or governance buttons missing?** | Verify you are the online full GM selected under **Designated approving GM**, then check the relevant world switches. Keep just one GM window writing. |
| **An incomplete transaction or combat action blocks edits.** | Pause the table, keep the original window open and [reconcile](#handoff). Use **Ledger and recovery → Undo or recover last active entry** for transactions or **Recover interrupted action** for combat. Close only after manual verification. |
| **Where did my combat dock go?** | Expand the dock and check the client **Combat dock** setting and encounter tracking. Outside combat select an observable token for a read-only nameplate. |
| **Player clicks Attack, Shop, or drags an item, and nothing changes immediately.** | By design, players only submit intents. Have the **designated online GM** click **“Record action”**, **“Review request”**, or **“Review purchase”** on the private whisper card in chat. |
| **Imported actors or maps show default artwork.** | Check failures and pending paths in the report. For Mode A, copy from the checklist and reload. If restoration failed, repair storage or permissions and retry the same volumes. Re-export from the original if an early exporter omitted prototype artwork. |
| **Imported scenes don't appear in the top navigation bar.** | Check the import notice: if none had navigation enabled, right-click the scene in the **Scenes** sidebar → Configure → enable Navigation. |
| **“Complete rest” says less than 24 hours have passed.** | Check game time rather than jumping ahead to bypass the guard. When eligible, recover once via the sheet or world clock after actual rest. |

---

<a id="reference"></a>

## 11. Appendix: Permissions and undo reference

### 11.1 GM vs. Player Permission Summary

| Task | Player | Designated Online GM |
|---|---|---|
| Theme, Combat Dock toggle, Content Language | ✅ Per-client | ✅ Per-client |
| Search compendiums & rankings, read greyed-out restricted items & ban reasons | ✅ (secret actors hidden) | ✅ Full visibility |
| Standard attack, actions, carried consumables, shop orders, compendium drops | ✅ Queues request for GM | ✅ Resolves & commits |
| Spells/metamagic, full attacks, toggles, delay/ready, end turn, summons | Request for eligible owned characters | Review, adjudicate and apply |
| Manual skills and shared vault | Private checks on owned sheets; claims or delegated proposals | Edit skills, verify HD, delegate and approve |
| Overrides, defenses, Survival, hazards, reports, Chronicle and recovery | No management access | Exclusive management |
| Character wizard/leveling/exceptions, overrides/house rules, GM prep, governance, clock, migration, preset sync | ❌ Hidden / protected | ✅ Exclusive access |

### 11.2 Undo reference (resolve combat events before ending combat)

| What Went Wrong | Where to Undo (Reverse Order) |
|---|---|
| **Wrong damage, spell cast, or condition applied** | Chat card **“Undo application”** · Combat Tracker **“Undo last resolution”** · HUD **“Undo”** |
| **Accidental potion / scroll / wand use** | Combat Tracker **“Undo consumable”** |
| **Wrong action pip recorded (Standard / Move / Step)** | Combat Tracker **“Undo last action record (not position)”** |
| **Accidental class pool spend (performance / rage / etc.)** | Sheet *Race, pools, traits & skills* → **“Undo last”** beside the pool |
| **Mistake during level-up** | Sheet *Build & statistics* → **“Undo last level”** |
| **Team distribution, XP, camp or manual rest** | Check the latest entry in Party Economy Manager, Award / undo XP, Party overview & camp or the manual sheet. Shared ledger order applies. |
| **Summon, form, injury or hazard** | Tracker in combat; ledger for out-of-combat injury, original sheet for out-of-combat hazards. Dismissal is not undo. |
| **Bad house rule or GM override** | Rule Elements dialog **“Undo last edit”** · GM Override **“Restore automatic totals”** |
| **Accidental shop sale, loot split, or crafting schedule** | **Actors sidebar → “Ledger and recovery” → “Undo or recover last active entry”** *(do not use Queue Cancel to undo a misclick)* |
| **Unwanted random encounter, paired portal, or grid align** | **Scenes sidebar → “GM prep” → “Clear / undo”** → pick the batch |
| **Accidental stairs/portal crossing** | **Scenes sidebar → “Stairs, portals and terrain” → “Undo or recover last crossing”** |
| **Unwanted cross-world preset sync** | **Compendiums sidebar → “World presets” → “Roll back last sync”** |
