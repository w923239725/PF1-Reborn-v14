import { deflateSync } from "node:zlib";
import { afterEach, expect, it, vi } from "vitest";
import { decode, diff, encode } from "../src/presets/settings";
import { defaultPalette } from "../src/preferences";
import { appearanceChoices, applyAppearance, currentCursorPreference, currentTheme,
  populateAppearanceSelect, registerCursorPack, registerTheme, themeTokens, validPalette, watchSkin } from "../src/sdk/skin";

const moduleId="example-skins", scope="pf1-reborn";
const theme={moduleId,id:`${moduleId}--dusk`,name:"Dusk & Gold",tokens:{background:"#183344",accent:"hsl(35 70% 55%)"}};
const pack={moduleId,id:`${moduleId}--quill`,name:"Quill",size:32,priority:5};
const cleanup=[];
const keep=release=>{cleanup.push(release);return release;};
afterEach(()=>{
  for (const release of cleanup.splice(0)) release();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function surface() {
  const css=new Map();
  return {css,root:{dataset:{},style:{setProperty:(name,value)=>css.set(name,value),removeProperty:name=>css.delete(name)}}};
}

function fixture() {
  const module={active:true};
  const values={theme:"fantasy",cursorPack:"auto",fantasyCursor:true};
  const registrations=new Map(["theme","cursorPack"].map(key=>[`${scope}.${key}`,{namespace:scope,key,scope:"client",type:String}]));
  const warn=vi.fn(),gm={id:"gm",isGM:true,active:true};
  vi.stubGlobal("game",{modules:new Map([[moduleId,module]]),i18n:{lang:"en",localize:key=>key},
    settings:{get:(_,key)=>key==="labGM"?gm.id:values[key],settings:registrations},
    user:gm,users:new Map([[gm.id,gm]]),socket:{connected:true},combats:[]});
  vi.stubGlobal("ui",{notifications:{warn}});
  const {root,css}=surface();
  watchSkin(()=>applyAppearance(root));
  applyAppearance(root);
  return {module,values,warn,root,css};
}

it.each(["white","#fff","#fffd","rgb(250, 250, 250)","rgb(100% 100% 100%)","hsl(0 0% 95%)"])("R1-L1 detects light extension color %s",background=>{
  const {root,values}=fixture();
  values.theme=theme.id;
  keep(registerTheme({...theme,tokens:{background}}));
  expect(root.dataset.pf1ColorMode).toBe("light");
});

it.each(["transparent","#0000","#fff0","#ffffff00","rgba(255,255,255,0)","rgb(100% 100% 100% / 0%)","hsla(90,20%,98%,0)"])(
  "R2-L2 treats %s like an unspecified extension background",background=>{
    const {root,values}=fixture();
    values.theme=theme.id;
    const release=registerTheme({...theme,tokens:{accent:"#abc"}});
    const mode=root.dataset.pf1ColorMode;
    release();
    keep(registerTheme({...theme,tokens:{background}}));
    expect(root.dataset.pf1ColorMode).toBe(mode);
  });

function picker() {
  return {value:"",children:[],ownerDocument:{createElement:()=>({})},
    replaceChildren(...options){this.children=options;}};
}

function png(size) {
  const chunk=(type,data=Buffer.alloc(0))=>{
    const body=Buffer.concat([Buffer.from(type),data]);
    let crc=0xffffffff;
    for (const byte of body) {
      crc^=byte;
      for (let bit=0;bit<8;bit++) crc=crc>>>1^(crc&1?0xedb88320:0);
    }
    const result=Buffer.alloc(body.length+8);
    result.writeUInt32BE(data.length);
    body.copy(result,4);
    result.writeUInt32BE((crc^0xffffffff)>>>0,result.length-4);
    return result;
  };
  const header=Buffer.alloc(13);
  header.writeUInt32BE(size);
  header.writeUInt32BE(size,4);
  header[8]=8;header[9]=6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",header),
    chunk("IDAT",deflateSync(Buffer.alloc(size*(4*size+1)))),chunk("IEND")]);
}
const dataPng=size=>`data:image/png;base64,${png(size).toString("base64")}`;

it("updates open surfaces and theme pickers on late registration, removal and deactivation",()=>{
  vi.useFakeTimers();
  const {module,values,root,css}=fixture();
  const select=picker();
  values.theme=theme.id;
  populateAppearanceSelect(select,"theme");
  expect(select.value).toBe("fantasy");

  const tokens={...theme.tokens};
  const remove=keep(registerTheme({...theme,tokens}));
  tokens.background="red";
  populateAppearanceSelect(select,"theme",true);
  expect(select.value).toBe(theme.id);
  expect(select.children.find(option=>option.value===theme.id).textContent).toBe(theme.name);
  expect(root.dataset.pf1Theme).toBe(theme.id);
  expect(css.get("--pf1-theme-background")).toBe("#183344");
  const closed=surface();
  applyAppearance(closed.root);
  remove();
  expect(root.dataset.pf1Theme).toBe("fantasy");
  expect(css.size).toBe(0);
  expect(closed.css.size).toBe(0);

  keep(registerTheme(theme));
  remove();
  expect(currentTheme()).toBe(theme.id);
  module.active=false;
  vi.advanceTimersByTime(250);
  expect(root.dataset.pf1Theme).toBe("fantasy");
  expect(root.dataset.pf1CustomTheme).toBeUndefined();
  expect(css.size).toBe(0);
  expect(appearanceChoices("theme")).not.toHaveProperty(theme.id);
});

it("rejects foreign, inactive and non-declarative themes without altering the current appearance",()=>{
  const {module,root}=fixture();
  const inspect=vi.fn(()=>"#fff");
  const accessor={get accent(){return inspect();}};
  for (const invalid of [{...theme,id:"other--dusk"}, {...theme,selector:"body"},
    {...theme,tokens:accessor},{...theme,tokens:{position:"red"}},{...theme,tokens:{accent:"url(x)"}},
    {...theme,tokens:{accent:"var(--color)"}},{...theme,tokens:{accent:"#fff; color:red"}},
    {...theme,tokens:{accent:"rgb(0 0 0) !important"}}]) expect(()=>registerTheme(invalid)).toThrow();
  expect(inspect).not.toHaveBeenCalled();
  module.active=false;
  expect(()=>registerTheme(theme)).toThrow(/Inactive/);
  expect(root.dataset.pf1Theme).toBe("fantasy");
});

it("admits only locally fetched, decoded PNGs and clears cursor overrides on off and unregister",async()=>{
  const {values,root,css,warn}=fixture();
  vi.stubGlobal("document",{baseURI:"https://table.example/vtt/game"});
  vi.stubGlobal("location",{origin:"https://table.example"});
  const fetch=vi.fn(async()=>new Response(png(64)));
  vi.stubGlobal("fetch",fetch);
  const bitmap=vi.fn(async blob=>{
    const header=new DataView(await blob.arrayBuffer());
    return {width:header.getUint32(16),height:header.getUint32(20),close(){}};
  });
  vi.stubGlobal("createImageBitmap",bitmap);
  for (const src of ["https://table.example/a.png", "modules/other/a.png", `modules/${moduleId}/../a.png`,
    `modules/${moduleId}/img/%2e%2e/a.png`, `modules/${moduleId}/img/a.png?x`, "data:image/svg+xml;base64,AAAA"])
    expect(()=>registerCursorPack({...pack,src})).toThrow();
  expect(fetch).not.toHaveBeenCalled();
  const src=`modules/${moduleId}/images/quill.png`;
  const remove=keep(registerCursorPack({...pack,src,size:64}));
  expect(root.dataset.pf1FantasyCursor).toBe("");
  expect(root.dataset.pf1CursorPack).toBeUndefined();
  await vi.waitFor(()=>expect(root.dataset.pf1CursorPack).toBe(pack.id));
  expect(fetch).toHaveBeenCalledWith("https://table.example/vtt/modules/example-skins/images/quill.png",
    expect.objectContaining({mode:"same-origin",redirect:"error"}));
  expect(bitmap).toHaveBeenCalledOnce();
  expect(css.get("--pf1-cursor-image")).toContain(dataPng(64));
  expect(root.dataset.pf1FantasyCursor).toBeUndefined();
  values.cursorPack="off";
  applyAppearance(root);
  expect(root.dataset.pf1CursorPack).toBeUndefined();
  expect(root.dataset.pf1FantasyCursor).toBeUndefined();
  expect(css.size).toBe(0);
  values.cursorPack=pack.id;
  applyAppearance(root);
  expect(root.dataset.pf1CursorPack).toBe(pack.id);
  remove();
  expect(root.dataset.pf1FantasyCursor).toBe("");
  expect(css.size).toBe(0);
  expect(warn).not.toHaveBeenCalled();
});

it("uses the highest verified priority in auto, honors explicit selection, and ignores failed or revoked probes",async()=>{
  const {values,root,warn}=fixture();
  const failed=`${moduleId}--invalid`, revoked=`${moduleId}--revoked`, other=`${moduleId}--arrow`;
  const close=vi.fn();
  const bitmap=vi.fn(async()=>({width:32,height:32,close}));
  vi.stubGlobal("createImageBitmap",bitmap);
  keep(registerCursorPack({...pack,id:failed,src:dataPng(64),priority:99}));
  const cancel=keep(registerCursorPack({...pack,id:revoked,src:dataPng(32),priority:999}));
  cancel();
  keep(registerCursorPack({...pack,id:other,src:dataPng(32),priority:1}));
  keep(registerCursorPack({...pack,src:dataPng(32)}));
  await vi.waitFor(()=>{
    expect(root.dataset.pf1CursorPack).toBe(pack.id);
    expect(warn).toHaveBeenCalledOnce();
  });
  expect(close).toHaveBeenCalledTimes(2);
  expect(Object.keys(appearanceChoices("cursorPack"))).toEqual(["auto","off",other,pack.id]);
  values.cursorPack=other;
  applyAppearance(root);
  expect(root.dataset.pf1CursorPack).toBe(other);
  values.cursorPack=failed;
  applyAppearance(root);
  expect(root.dataset.pf1CursorPack).toBe(pack.id);
});

it("reports a decoder failure even with the declared PNG dimensions",async()=>{
  const {root,warn}=fixture();
  vi.stubGlobal("createImageBitmap",vi.fn().mockRejectedValue(Error("Invalid image data")));
  keep(registerCursorPack({...pack,src:dataPng(32)}));
  await vi.waitFor(()=>expect(warn).toHaveBeenCalledOnce());
  expect(root.dataset.pf1FantasyCursor).toBe("");
  expect(root.dataset.pf1CursorPack).toBeUndefined();
  expect(appearanceChoices("cursorPack")).not.toHaveProperty(pack.id);
});

it("keeps dynamic appearance IDs portable in v1 presets with safe fallbacks in another world",()=>{
  const {values}=fixture();
  game.modules.clear();
  const row=(key,value)=>({module:scope,key,scope:"client",value});
  const legacy=[row("theme","legacy")], extended=[row("theme",theme.id),row("cursorPack",pack.id)];
  expect(decode(encode(legacy)).result).toEqual(legacy);
  const incoming=decode(encode(extended));
  expect(incoming).toEqual({result:extended,missing:[],blocked:0});
  expect(diff(incoming.result).map(({after})=>after)).toEqual(extended);
  Object.assign(values,Object.fromEntries(extended.map(({key,value})=>[key,value])));
  expect(currentTheme()).toBe("fantasy");
  expect(currentCursorPreference()).toBe("auto");
  expect(()=>encode([row("theme","https://other.example/theme")])).toThrow();
});

it("keeps layout, shape and spacing independent when swapping all eleven SDK colors and the custom palette",()=>{
  const {values,root,css}=fixture();
  Object.assign(values,{sheetLayout:"modern-dashboard",sheetShape:"rounded",sheetDensity:"spacious",
    theme:"custom",customPalette:{...defaultPalette,accent:"#facade"}});
  const axes={pf1Layout:"modern-dashboard",pf1Shape:"rounded",pf1Density:"spacious"};
  applyAppearance(root);
  expect(root.dataset).toMatchObject({...axes,pf1Theme:"custom",pf1ColorMode:"light"});
  expect(css.get("--pf1-theme-accent")).toBe("#facade");
  expect(css.get("--pf1-theme-accent-text")).toBe("#000000");
  values.customPalette.accent="#002030";
  applyAppearance(root);
  expect(css.get("--pf1-theme-accent-text")).toBe("#ffffff");
  const tokens=Object.fromEntries(themeTokens.map(t=>[t,"#123456"]));
  values.theme=theme.id;
  const remove=keep(registerTheme({...theme,tokens}));
  expect(root.dataset).toMatchObject({...axes,pf1Theme:theme.id,pf1ColorMode:"dark"});
  expect([...css.values()]).toEqual(Array(11).fill("#123456"));
  remove();
  expect(root.dataset).toMatchObject({...axes,pf1Theme:"fantasy"});
  expect(css.size).toBe(0);
  values.theme="legacy";
  applyAppearance(root);
  expect(root.dataset).toMatchObject({...axes,pf1Theme:"legacy"});
  expect(appearanceChoices("theme")).not.toHaveProperty("legacy");
});

it("rejects non-RGB or extra palette channels at the import boundary and ignores corrupt saved colors",()=>{
  const {values,root,css}=fixture();
  const row=(key,value)=>({module:scope,key,scope:"client",value});
  const rows=[row("sheetLayout","example--custom"),row("theme","custom"),row("sheetShape","rounded"),
    row("sheetDensity","comfortable"),row("customPalette",defaultPalette)];
  for (const r of rows) game.settings.settings.set(`${scope}.${r.key}`,{...r,namespace:scope});
  expect(decode(encode(rows)).result).toEqual(rows);
  const getter=vi.fn(()=>"#000000");
  expect(validPalette({...defaultPalette,get text(){return getter();}})).toBe(false);
  expect(getter).not.toHaveBeenCalled();
  for (const invalid of [{text:"#abc"},{text:"#000000ff"},{text:"#ffffff "},{surface:"var(--x)"},
    {accent:"red"},{background:"rgb(1,2,3)"},{extra:"#ffffff"}]) {
    const palette={...defaultPalette,...invalid};
    expect(()=>encode([row("customPalette",palette)])).toThrow("Invalid");
    Object.assign(values,{theme:"custom",customPalette:palette});
    applyAppearance(root);
    expect(css.get("--pf1-theme-text")).toBe(defaultPalette.text);
    expect(css.get("--pf1-theme-background")).toBe(defaultPalette.background);
  }
  expect(()=>encode([row("sheetShape","compact")])).toThrow("Invalid");
  expect(()=>encode([row("sheetDensity","rounded")])).toThrow("Invalid");
  expect(()=>encode([row("sheetLayout","../../file")])).toThrow("Invalid");
});
