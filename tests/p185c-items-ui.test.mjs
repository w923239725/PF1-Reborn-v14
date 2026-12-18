import { readFileSync } from "node:fs";
import Handlebars from "handlebars";
import { afterEach, expect, it, vi } from "vitest";
import { buildItemViewModel, containerRows, firstAction, joinNotes, removeAction, splitNotes } from "../src/item/editor";
import { field } from "../src/item/editor-fields";
import { initItemSheets } from "../src/item/sheet";

afterEach(()=>vi.unstubAllGlobals());

it.each(["item","spell"])("does not print sealed %s data or render a submission path",template=>{
  const hbs=Handlebars.create();
  hbs.registerHelper("eq",(a,b)=>a===b);
  hbs.registerHelper("localize",key=>key);
  const render=hbs.compile(readFileSync(new URL(`../public/templates/${template}.hbs`,import.meta.url),"utf8"));
  const document={type:template==="item"?"gear":"spell",name:"Hidden relic",img:"hidden.webp",
    system:{identified:false,unidentifiedName:"Brass <rod>",contentId:"hidden-id",summary:"hidden summary",weight:1}};
  const result=render({document,editable:true});
  expect(result).toContain("Brass &lt;rod&gt;");
  expect(result).not.toMatch(/hidden|data-item-editor|data-reborn-media|input|textarea/i);
  expect(()=>buildItemViewModel(document)).toThrow();
  document.system.identified=true;
  document.system.seal="vault";
  expect(render({document,editable:true})).not.toMatch(/hidden|data-item-editor|data-reborn-media/i);
  expect(()=>buildItemViewModel(document)).toThrow();
  document.system.seal="";
  expect(render({document,editable:true})).not.toMatch(/type="submit"|<form/);
  document.system._source={identification:{status:"misidentified"}};
  expect(()=>buildItemViewModel(document)).toThrow();
});

it("keeps base AC, spell fields, expiry and custom skill data independent of the live document",()=>{
  const doc={name:"Shield",type:"gear",system:{kind:"shield",quantity:0,defense:2,details:{category:"shield",enhancement:3}}};
  const vm=buildItemViewModel(doc);
  vm.value.details.enhancement=4;
  expect(vm.result()).toMatchObject({gear:{quantity:0,defense:2},details:{enhancement:4}});
  expect(doc.system.details.enhancement).toBe(3);
  const skill={ability:"cha",rank:4,trained:true,background:true,classSkill:true,acp:false};
  for (const details of [{category:"skill",skill},{category:"buff",duration:"5 rounds",expiresAt:85},
    {category:"spell",components:"V, S",level:0,school:"Illusion",bindings:"wizard",area:"10 ft",sr:"yes"}]) {
    const editor=buildItemViewModel({name:"Custom",type:details.category,system:{details,enabled:false}});
    editor.value.summary="Edited";
    expect(editor.result()).toMatchObject({summary:"Edited",details,enabled:false});
  }
});

it("preserves the active action across deletions, rejects incomplete actions and keeps legacy rules out of changes",()=>{
  const a=firstAction("feat","A");
  a.technique.manual="GM adjudication";
  const vm=buildItemViewModel({name:"A",type:"feat",system:{technique:a.technique,house:{entries:[{target:"ac"}]}}});
  const d=vm.value.details;
  expect(d.actions).toEqual([a]);
  expect(d.changes).toBeUndefined();
  d.actions.push(firstAction("feat","B"));
  expect(()=>vm.result()).toThrow();
  d.actions[1].technique.parts.push({type:"fire",count:2,faces:6,flat:1});
  d.actions.push({...a,name:"C"});
  d.activeAction=2;
  removeAction(d,0);
  expect(vm.result().details.activeAction).toBe(1);
  expect(d.actions[1].name).toBe("C");
  removeAction(d,1);
  expect(vm.result().details.activeAction).toBe(0);
  removeAction(d,0);
  expect(vm.result().details.activeAction).toBeUndefined();
});

it("keeps free notes intact while storing non-executable class and race records",()=>{
  const notes="Line one\nLine two\n",entries={hitDie:"d8",land:"30",fly:"60",bab:"3/4"};
  expect(splitNotes(joinNotes(notes,entries))).toEqual({notes,entries});
  const unrelated="Original notes\n\n[PF1 · Details]\nother: text";
  expect(splitNotes(unrelated)).toEqual({notes:unrelated,entries:{}});
});

it("projects only readable container rows and rechecks identification before opening one",async()=>{
  vi.stubGlobal("game",{user:{},i18n:{lang:"en"}});
  const items=[];
  items.get=id=>items.find(i=>i.id===id);
  const actor={isOwner:true,testUserPermission:()=>true,items,
    getFlag:()=>JSON.stringify([["visible","bag"],["hidden","bag"],["private","bag"]])};
  for (const id of ["bag","visible","hidden","private"]) items.push({
    id,name:id,type:"gear",parent:actor,testUserPermission:()=>true,visible:true,sheet:{render:vi.fn()},
    system:{kind:"gear",quantity:1,weight:3,carried:true,price:20,identified:id!=="hidden",private:id==="private"}
  });
  items[0].system.details={category:"container",weightPercent:0};
  const rows=containerRows(items[0]);
  expect(rows.map(r=>[r.id,r.weight,r.carried])).toEqual([["visible",3,0]]);
  items[1].system.identified=false;
  await expect(rows[0].open()).rejects.toMatchObject({code:"Conflict"});
  expect(items[1].sheet.render).not.toHaveBeenCalled();
});

it("binds an editable field by its declared key, not a substituted native form path",()=>{
  const element=()=>Object.assign(new EventTarget(),{dataset:{},ownerDocument:{createElement:element},
    append(){},closest:()=>null,matches:()=>false});
  const gear={price:10,quantity:1};
  const input=field(element(),gear,"quantity","Quantity",{num:[0,99],required:true});
  expect(input.name).toBeUndefined();
  input.name="system.price";
  input.dataset.itemField="price";
  input.value="0";
  input.dispatchEvent(new Event("input"));
  expect(gear).toEqual({quantity:0,price:10});
});

it("keeps only the native identification controls and blocks both inherited form submit paths",async()=>{
  const hooks={};
  vi.stubGlobal("Hooks",{on:(name,fn)=>{hooks[name]=fn;}});
  vi.stubGlobal("game",{i18n:{lang:"en"}});
  initItemSheets();
  const form=new EventTarget(),native={dataset:{reborn:"identify"}},title={textContent:"Secret",removeAttribute(){}};
  const card={ownerDocument:{createElement:()=>({})},matches:()=>true,children:[{textContent:"Secret"},native],
    closest:q=>q==="form"?form:null,querySelectorAll:()=>[native],
    replaceChildren(){this.children=[];},append(child){this.children.push(child);}};
  const html={querySelector:key=>key==="[data-item-card]"?card:key===".window-title"?title:null};
  const submit=vi.fn(),app={item:{type:"gear",system:{weight:2,unidentifiedName:"Rod",_source:{identified:false}}},
    _processSubmitData:submit,render:vi.fn(),close:vi.fn()};
  hooks.renderSpellSheet(app,html);
  const render=app.render;
  hooks.renderGearSheet(app,html);
  expect(app.render).toBe(render);
  expect(title.textContent).toBe("Rod");
  expect(card.children).toEqual([{textContent:"Rod"},{textContent:"Unidentified · 2 lb"},native]);
  expect(form.dispatchEvent(new Event("submit",{cancelable:true}))).toBe(false);
  await app._processSubmitData({"system.identified":true});
  expect(submit).not.toHaveBeenCalled();
  hooks.closeApplicationV2(app);
});
