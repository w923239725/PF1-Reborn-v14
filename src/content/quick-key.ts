let open:(()=>void)|undefined;
const cards=new WeakMap<HTMLElement,foundry.documents.Actor>();

export function trackQuickCard(card:HTMLElement,actor:foundry.documents.Actor) {
  cards.set(card,actor);
}

export const quickCardTarget=(card:HTMLElement)=>cards.get(card);

export function bindQuickSearch(launch:()=>void) {
  open=launch;
}

export function launchQuickSearch() {
  if (!open) return false;
  open();
  return true;
}
