import { ClassData, CreatureData, GearData, HazardData, LootData, SpellData, SpecialtyData } from "./models";
import { initCoreSheets } from "./core/sheets";
import { initHazards } from "./core/hazard";
import { formControl, initForms } from "./core/forms";
import { initWorkbench } from "./forms";
import { followerControl, initFollowers } from "./core/followers";
import { initLibrary } from "./library";
import { initRegions } from "./spells/effects";
import { initLab } from "./lab/foundry";
import { initCombat } from "./lab/combat";
import { initIntents, intentBar } from "./lab/intents";
import { initArchives } from "./lab/archives";
import { initLifecycle } from "./lifecycle";
import { initCharacter } from "./character/sheet";
import { initDaily } from "./character/lifecycle";
import { initRules } from "./character/editor";
import { initImport } from "./exchange/panel";
import { initMediaPicker } from "./exchange/picker";
import { initEconomy } from "./economy/panel";
import { initIntegrations } from "./integrations";
import { initSbc } from "./sbc/panel";
import { initFlow } from "./flow";
import { initPresets } from "./presets/panel";
import { initClock } from "./time/panel";
import { initDevices } from "./spells/device-panel";
import { initPassages } from "./lab/passage";
import { initPrivateEvents } from "./lab/private-events";
import { initLoadouts } from "./character/loadout";
import { initOptions } from "./lab/options";
import { initCards } from "./lab/cards";
import { initActions } from "./lab/actions";
import { initCompact } from "./character/compact";
import { initDrops } from "./character/drop";
import { initDashboard } from "./character/dashboard";
import { initSizes } from "./character/size-panel";
import { initContentPanel, initPoolRequests } from "./content/panel";
import { initHud, refreshHud, refreshGestures } from "./hud/dock";
import { initFxPanel } from "./qol/fx-panel";
import { initIdentification } from "./qol/identify";
import { initReactions } from "./qol/reactions";
import { initRoutine } from "./qol/routine";
import { openRoutines } from "./qol/routine-panel";
import { initGovernance } from "./governance";
import { initPrep } from "./prep";
import { initAudit } from "./prereq/panel";
import { initChronicle } from "./chronicle";
import { initDepth } from "./depth";
import { initDefense } from "./defense";
import { initActorLocales } from "./content/actor-locale";
import { initPageLanguages } from "./content/page-language";
import { initExperience } from "./character/experience";
import { initPanels } from "./sdk/display";
import { initHandoff, initQuarter, lootControls } from "./quarter";
import { openParty } from "./quarter/panel";
import { initBars, resetBars, toggleBarsLock } from "./hud/bars";
import { initDirectories } from "./exchange/directories";
import { initUX } from "./ux";
import { initRequests } from "./ux/requests";
import { initExploration } from "./ux/exploration";
import { initVitals } from "./ux/vitals";
import { initBirth } from "./character/wizard";
import { initProfile } from "./character/profile-panel";
import { report } from "./lab/authority";
import { initSheetBlueprints } from "./sheet";
import { initInventoryCreation } from "./sheet/inventory-create";
import { initItemEdits } from "./item/service";
import { initItemSheets } from "./item/sheet";
import { initPickers } from "./picker";

const { api, apps, sheets } = foundry.applications;
const systemId = "pf1-reborn";

class CreatureSheet extends api.HandlebarsApplicationMixin(sheets.ActorSheetV2) {
  static override DEFAULT_OPTIONS = {
    tag: "form",
    form: { submitOnChange: false, closeOnSubmit: false },
    window: { resizable:true },
    position: { width: 910, height: 780 }
  };

  static override PARTS = {
    body: { template: `systems/${systemId}/templates/actor.hbs` }
  };
}

class GearSheet extends api.HandlebarsApplicationMixin(sheets.ItemSheetV2) {
  static override DEFAULT_OPTIONS = {
    tag: "form",
    form: { submitOnChange: false, closeOnSubmit: false },
    window: { resizable:true },
    position: { width: 760, height: 690 }
  };

  static override PARTS = {
    body: { template: `systems/${systemId}/templates/item.hbs` }
  };
}

class SpellSheet extends GearSheet {
  static override PARTS = { body: { template: `systems/${systemId}/templates/spell.hbs` } };
}

Hooks.once("init", () => {
  CONFIG.Actor.dataModels.character = CreatureData;
  CONFIG.Actor.dataModels.npc = CreatureData;
  CONFIG.Actor.dataModels.hazard = HazardData;
  CONFIG.Actor.dataModels.loot = LootData;
  CONFIG.Item.dataModels.gear = GearData;
  CONFIG.Item.dataModels.spell = SpellData;
  CONFIG.Item.dataModels.feat = SpellData;
  CONFIG.Item.dataModels.buff = SpellData;
  CONFIG.Item.dataModels.race = SpellData;
  CONFIG.Item.dataModels.class = ClassData;
  CONFIG.Item.dataModels.trait = SpellData;
  CONFIG.Item.dataModels.skill = SpecialtyData;
  apps.DocumentSheetConfig.registerSheet(foundry.documents.Item, systemId, SpellSheet, {
    label: "Reborn.Magic.card", types: ["spell","feat","buff","race","class","trait","skill"], makeDefault: true
  });
  apps.DocumentSheetConfig.registerSheet(foundry.documents.Actor, systemId, CreatureSheet, {
    label: "Reborn.ActorSheet", types: ["character", "npc"], makeDefault: true
  });
  apps.DocumentSheetConfig.registerSheet(foundry.documents.Item, systemId, GearSheet, {
    label: "Reborn.ItemSheet", types: ["gear"], makeDefault: true
  });
  initLab();
  initHandoff();
  initPrivateEvents();
  initLoadouts();
  initOptions();
  initFlow();
  initPresets();
  initClock();
  initDevices();
  initPassages();
  initLifecycle();
  initLibrary();
  initCharacter({deferGrowth:true});
  initRequests();
  initInventoryCreation();
  initItemEdits();
  initPoolRequests();
  initBirth();
  initExploration();
  initVitals();
  initProfile();
  initDaily();
  initRules();
  initIntegrations(refreshHud,refreshGestures);
  initFxPanel();
  initIdentification();
  initReactions();
  initRoutine(openRoutines);
  initSbc();
  game.settings.register(systemId,"marketReversalEpochs",{scope:"world",config:false,type:Array,default:[]});
  initEconomy();
  initQuarter();
  initChronicle();
  initRegions();
  initCards();
  initActions();
  initCombat();
  initArchives();
  initSizes();
  initMediaPicker();
  initCompact((actor,bar)=>{formControl(actor,bar);followerControl(actor,bar);intentBar(actor,bar);lootControls(actor,bar);},lootControls);
  initDashboard();
  initExperience();
  initIntents();
  initDepth();
  initDefense();
  initCoreSheets();
  initHazards();
  initForms();
  initWorkbench();
  initFollowers();
  initContentPanel();
  initImport();
  initDrops();
  initGovernance(refreshHud);
  initAudit();
  initPrep();
  initHud();
  initActorLocales();
  initPageLanguages();
  initPanels();
  initDirectories();
  initBars();
  initUX({openParty:()=>void openParty().catch(report),resetBars,toggleBarsLock});
  initSheetBlueprints();
  initItemSheets();
  initPickers();
});
