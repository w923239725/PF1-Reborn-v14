export function appearance(s:{unidentifiedName?:string}) {
  const label=s.unidentifiedName?.trim();
  return label && label.length<=100 && !/[<>\p{C}]|@[\w-]+\[|\[\[/u.test(label)?label:
    game.i18n.lang==="cn"?"未鉴定的物品":"Unidentified Item";
}
