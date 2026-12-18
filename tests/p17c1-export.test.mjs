import { afterEach, describe, expect, it, vi } from "vitest";
import { parseFragment } from "parse5";
import { planBundle } from "../src/exchange/bundle";
import { onlineExporter, readZip, sha } from "../src/exchange/contract";
import { downloadExport, downloadVolumes, exportOptions } from "../src/exchange/export-ui";
import { prepareExportMedia } from "../src/exchange/media";
import { exportMediaEstimate, exportMediaPlan } from "../src/exchange/media-plan";

const MiB=1024*1024;
const png=(byte=1)=>Uint8Array.of(137,80,78,71,13,10,26,10,byte);
const scan=(routes)=>{
  const fetch=vi.fn(async (url,{method})=>{
    const row=routes.get(url);
    if (!row) return new Response(null,{status:404});
    const size=row.size??row.body?.length,headers={"content-type":row.type??"image/png"};
    if (size!==undefined) headers["content-length"]=String(size);
    return new Response(method==="GET"?(row.stream?.()??row.body):null,{headers});
  });
  vi.stubGlobal("fetch",fetch);
  return fetch;
};
const gets=fetch=>fetch.mock.calls.filter(([,options])=>options.method==="GET").map(([path])=>path);
afterEach(()=>vi.unstubAllGlobals());

describe("P17C-1 online media export",()=>{
  it("lets the browser download each named ZIP without the host opening the blob in a new tab",async()=>{
    const names=[],bubbled=[],events=[];
    class Dialog extends EventTarget {
      element={querySelector:()=>({append:link=>{
        const event=new Event("click",{cancelable:true});
        link.onclick(event);
        if (!event.cancelBubble) bubbled.push(link.href);
        if (!event.defaultPrevented) names.push(link.download);
        events.push(link.href);
      }})};
      async render(){}
      async close(){this.dispatchEvent(new Event("close"));}
    }
    vi.stubGlobal("foundry",{applications:{api:{DialogV2:Dialog}}});
    vi.stubGlobal("document",{createElement:()=>({focus(){}})});
    vi.stubGlobal("innerWidth",1200);
    const plan={count:2,size:2,async *parts(){yield Uint8Array.of(1);yield Uint8Array.of(2);}};
    vi.useFakeTimers();
    try {
      const done=downloadExport(false,plan,"sample",[],()=>{});
      await vi.runAllTimersAsync();
      expect(await done).toBe(true);
      expect(bubbled).toEqual([]);
      expect(names).toEqual(["sample.zip","sample-media-part2.zip"]);
      expect(new Set(events).size).toBe(2);
    } finally {vi.useRealTimers();}
  });
  it("uses HEAD only for mode A and produces a data ZIP with a reference checklist",async()=>{
    const fetch=scan(new Map([
      ["/art/portrait.png",{body:png()}],
      ["/art/marker.svg",{type:"image/svg+xml",size:25}],
      ["/icons/marker.png",{size:12}]
    ]));
    const {media,read}=await prepareExportMedia(["art/portrait.png","art/marker.svg","icons/marker.png","art/missing.png"],false);
    const reader=vi.fn(read);
    const head={format:"pf1-reborn",version:1,core:"13.351",system:"pf1",systemVersion:"11.11",exporter:onlineExporter,
      sourceFormat:"v13-exporter",sourceSystem:"pf1",importMode:"pf1-native",world:"fixture",created:"2026-12-18",
      groups:["folders"],modules:[],media,whispers:false};
    const rows=[{kind:"Folder",group:"folders",uuid:"Folder.Test",name:"Test",links:[],notes:[]}];
    const plan=await planBundle(head,rows,reader);
    const {value}=await plan.parts().next();
    const transfer=await readZip(value);
    expect(transfer.rows).toMatchObject(rows);
    expect(transfer.manifest.media.every(row=>!row.included && row.sha256===null)).toBe(true);
    expect(reader).not.toHaveBeenCalled();
    expect(gets(fetch)).toEqual([]);
    const html=exportMediaEstimate(media,plan,false);
    const table=parseFragment(html).childNodes[0];
    expect(table.childNodes[0].childNodes.map(tr=>tr.childNodes.length)).toEqual([2,2]);
    expect(html).toContain("Data/art/");
    expect(html).toContain("References · known size");
    expect(exportOptions(true)).toContain("为保真数据无缺，最后一包附带前序包的 SHA 校验及哈希，校验通过后才会全部导入");
    expect(html).toContain("1 · 2 · 1");
    const list=exportMediaPlan(media,false);
    expect(list.split("Copy manually: 1")[1].split("Reference only: 2")[0]).toContain("Data/art/portrait.png");
    expect(list.split("Reference only: 2")[1]).toContain("Data/art/marker.svg");
    expect(html+list+exportOptions(false)).not.toMatch(/\p{Script=Han}/u);
    expect(exportOptions(true)).not.toMatch(/Entire world|Export all media|SHA-256 checksums/);
  });

  it("streams eligible media beyond 85 MiB, preserves priority, and rechecks bytes on demand",async()=>{
    const signature=png(),large=(seed)=>{
      const chunk=new Uint8Array(MiB);
      chunk.set(signature);
      chunk[signature.length]=seed;
      return {size:29*MiB,stream:()=>{
        let chunks=29;
        return new ReadableStream({pull(controller){
          if (chunks--===0) controller.close();
          else controller.enqueue(chunk);
        }});
      }};
    };
    const routes=new Map([
      ["/art/token.png",large(1)],["/art/portrait.png",large(2)],["/maps/area.png",large(3)],
      ["/art/gem.png",{body:png()}],["/art/alias.png",{body:png()}],
      ["/art/unknown-size.png",{stream:()=>new ReadableStream({start(controller){
        controller.enqueue(png(3));controller.close();
      }})}],
      ["/art/over.png",{size:30*MiB+1}],["/art/marker.svg",{type:"image/svg+xml",size:10}],
      ["/art/spoof.png",{body:new Uint8Array(9)}]
    ]);
    const fetch=scan(routes);
    const {media,read}=await prepareExportMedia([...routes.keys()].map(path=>path.slice(1)).concat("art/%2e%2e/unsafe.png"),true);
    expect(media.filter(row=>row.included).map(row=>row.path)).toEqual(
      ["art/token.png","art/portrait.png","maps/area.png","art/gem.png","art/alias.png","art/unknown-size.png"]);
    expect(gets(fetch)).toEqual(
      ["/art/token.png","/art/portrait.png","/maps/area.png","/art/gem.png","/art/alias.png","/art/unknown-size.png","/art/spoof.png"]);
    expect(fetch.mock.calls.some(([path])=>path.includes("unsafe"))).toBe(false);
    expect(media.find(row=>row.path==="art/unknown-size.png").size).toBe(png(3).length);
    const key=`media/${await sha(png())}`;
    expect(await read(key)).toEqual(png());
    expect(gets(fetch).at(-1)).toBe("/art/gem.png");
    routes.set("/art/gem.png",{body:png(2)});
    await expect(read(key)).rejects.toThrow("预检后发生变化");
    await expect(read(`media/${"0".repeat(64)}`)).rejects.toThrow("不在已校验的清单");
    expect(gets(fetch).slice(-2)).toEqual(["/art/gem.png","/art/gem.png"]);
  });

  it("opens only one volume at a time and closes the iterator when a later download is canceled",async()=>{
    const made=[],finish=vi.fn();
    const plan={count:3,size:3,async *parts(){
      try {
        for (const number of [1,2,3]) {
          made.push(number);
          yield Uint8Array.of(number);
        }
      } finally {finish();}
    }};
    let release,checkReady;
    const wait=new Promise(resolve=>{release=resolve;});
    const ready=new Promise(resolve=>{checkReady=resolve;});
    const save=vi.fn(async (_name,_bytes,part)=>{
      if (part===2) return false;
      checkReady();
      return wait;
    });
    const writing=downloadVolumes(plan,"file",save);
    await ready;
    expect(made).toEqual([1]);
    release(true);
    await expect(writing).resolves.toBe(false);
    expect(save.mock.calls.map(([name])=>name)).toEqual(["file.zip","file-media-part2.zip"]);
    expect(made).toEqual([1,2]);
    expect(finish).toHaveBeenCalledOnce();
  });
});

it("snapshots prepared actor values, keeps HP provenance without a core record, and retains full scene geometry",async()=>{
  vi.stubGlobal("Hooks",{on(){}});
  vi.stubGlobal("game",{actors:new Map()});
  const {snapshot}=await import("../src/exchange/exporter");
  const system={
    abilities:{str:{total:18,value:16},dex:{total:"invalid",value:"12"},con:{total:0,value:10},wis:{value:13},cha:{total:8}},
    attributes:{hp:{nonlethal:0},cmb:{total:7},hd:{total:3}},nonlethal:5,
    skills:{per:{rank:1,cs:true,mod:5}}
  };
  const actor={uuid:"Actor.Fixture",name:"Fixture",type:"character",documentName:"Actor",system,toObject:()=>({system})};
  const delta={system:{attributes:{hp:{value:0,nonlethal:0}}}};
  const rawToken={actorId:"Unknown",x:500,y:400,width:1,height:1,elevation:0,disposition:0,delta};
  const token={uuid:"Scene.Room.Token.Local",name:"Local",documentName:"Token",actor,toObject:()=>rawToken};
  const linked={...token,uuid:"Scene.Room.Token.Linked",toObject:()=>({...rawToken,actorLink:true})};
  const rawScene={width:1000,height:800,padding:.25,grid:{type:1,size:100,distance:5,units:"ft"},
    background:{src:"maps/room.png",offsetX:15,offsetY:-5},walls:[{c:[10,20,30,40],door:1}],
    lights:[{x:30,y:40,config:{dim:15,bright:5}}]};
  const scene={uuid:"Scene.Room",name:"Room",documentName:"Scene",dimensions:{sceneX:250,sceneY:200},
    tokens:[token,linked],toObject:()=>rawScene};
  const media=new Set();
  const [room,local,linkedRow]=snapshot(scene,"scenes",media);
  expect(room.scene).toMatchObject({sceneX:250,sceneY:200,offsetX:15,offsetY:-5,
    walls:[[10,20,30,40]],wallData:[{door:1}],lights:[{x:30,y:40}]});
  expect(media).toEqual(new Set(["maps/room.png"]));
  expect(local.actor).toMatchObject({attributes:{str:18,dex:12,con:0,int:null,wis:13,cha:8},hd:3,
    stats:{nonlethal:0,cmb:7},skills:[{id:"perception",total:5}]});
  expect(local.parent).toBe(room.uuid);
  expect(local.token.overrides).toContain("nonlethal");
  expect(local.token.changed).toContain("hp.value");
  expect(local.core).toBeUndefined();
  expect(linkedRow.token.overrides).toBeUndefined();

  const weapon={uuid:"Item.Sword",name:"Training sword",type:"weapon",documentName:"Item",
    system:{identified:true,carried:true},toObject:()=>({})};
  const [identified]=snapshot(weapon,"items",media);
  expect(identified.item.legacy).toMatchObject({canonicalName:"Training sword",carried:true});
  const [unidentified]=snapshot({...weapon,system:{...weapon.system,identified:false}},"items",media);
  expect(unidentified.unidentified).toBe(true);
  expect(unidentified.item.legacy).toBeUndefined();
});
