import { scope } from "./lab/authority";

export type Flow="manual"|"assisted"|"auto";
export function flow():Flow {
  const mode=game.settings.get(scope,"flow");
  return mode==="assisted" || mode==="auto" ? mode : "manual";
}

export function initFlow() {
  game.settings.register(scope,"flow",{scope:"client",config:true,type:String,default:"assisted",
    name:"Reborn.Flow.mode",choices:{manual:"Reborn.Flow.manual",assisted:"Reborn.Flow.assisted",auto:"Reborn.Flow.auto"}});
}

export function liveInput(title:string,html:string,label:string,render:(node:HTMLElement)=>void) {
  return foundry.applications.api.DialogV2.input({
    window:{title},content:`<div class="reborn-battle">${html}</div>`,rejectClose:false,ok:{label},
    render:(_,dialog)=>render(dialog.element)
  });
}
