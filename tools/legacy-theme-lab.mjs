// Run only in a disposable Foundry world. The test submits a real actor form.
export async function checkParchment() {
  const scope="pf1-reborn";
  if (game.world.id!=="skin-test" || !game.user.isGM || game.settings.get(scope,"labGM")!==game.user.id)
    throw Error("Requires the designated GM in the isolated skin-test world");
  const check=(ok,message)=>{if (!ok) throw Error(message);};
  const next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  const theme=async value=>{await game.settings.set(scope,"theme",value);await next();};
  await theme("classic");
  const actor=await Actor.create({
    type:"character",name:"Parchment form test",system:{hp:{value:21},build:{
      version:1,race:"human",flexible:"wis",scores:{str:10,dex:12,con:14,int:14,wis:16,cha:10},
      steps:Array.from({length:8},(_,i)=>({job:"cleric",die:5,choice:"",variants:[],feats:[],ranks:{},
        ...((i+1)%4===0 && {boost:"wis"})}))
    }},items:[
      {type:"class",name:"Cleric",system:{contentId:"class-cleric",path:"travel"}},
      {type:"skill",name:"Perform (Dance)",system:{contentId:"skill-perform-dance",branch:"Stage",rank:1}}
    ]
  });
  await actor.sheet.render({force:true});
  const card=actor.sheet.element.querySelector(".reborn-card");
  const catalog=card.querySelector("[data-skill-id]");
  const controls=[...catalog.childNodes];
  const id=catalog.dataset.skillId;
  const tab=async key=>{card.querySelector(`[data-legacy-tab="${key}"]`).click();await next();};
  await theme("legacy");
  await tab("skills");
  const rows=[...card.querySelectorAll("[data-legacy-skill]")].filter(row=>row.dataset.legacySkill===id);
  check(rows.length===1 && rows[0].querySelectorAll("[data-reborn=rollBranch]").length===1 &&
    rows[0].querySelector("[data-reborn=skillRank]") && rows[0].querySelector("[data-reborn=addBranch]"),"Branch actions");
  await theme("classic");
  check(card.contains(catalog) && catalog.childNodes.length===controls.length &&
    controls.every((node,i)=>catalog.childNodes[i]===node),"Catalog restoration");
  await theme("legacy");
  await tab("features");
  const amount=card.querySelector("[data-pool=crb-hop] input");
  amount.value=String(Number(amount.max)+5);
  check(amount.validity.rangeOverflow && !amount.form,"Invalid amount must be independent");
  await tab("summary");
  const field=card.querySelector('[name="system.hp.value"]');
  const form=field.form;
  card.querySelector("[data-dashboard-edit]").open=true;
  field.value="20";
  check(amount.closest("[data-legacy-page]").hidden && form.checkValidity(),"Hidden amount blocked save");
  const before=actor.system.extensions.pools["crb-hop"].spent;
  form.requestSubmit(card.querySelector('[type="submit"]'));
  for (let i=0;i<100 && actor.system.hp.value!==20;i++) await new Promise(resolve=>setTimeout(resolve,50));
  check(actor.system.hp.value===20 && actor.system.extensions.pools["crb-hop"].spent===before,"Actor write");
  return {hp:actor.system.hp.value,spent:before,skillRows:rows.length};
}
