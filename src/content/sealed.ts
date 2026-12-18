// The persisted identification can differ from the prepared value on imported items.
export function sealedLocaleItem(item:{system:object}) {
  function masked(data:unknown) {
    if (!data || typeof data!=="object") return false;
    const identified:unknown=Reflect.get(data,"identified");
    const identity:unknown=Reflect.get(data,"identification");
    const read=(value:unknown,key:string):unknown=>value && typeof value==="object"?
      Object.getOwnPropertyDescriptor(value,key)?.value:undefined;
    const raw=read(identity,"status");
    const status=typeof raw==="string"?raw.trim().toLowerCase():undefined;
    return identified===false || read(identified,"value")===false || read(identity,"identified")===false ||
      status==="unidentified" || status==="misidentified" || Reflect.get(data,"unidentified")===true ||
      !!Reflect.get(data,"seal");
  }
  return masked(item.system) || !!item.system && masked(Reflect.get(item.system,"_source"));
}
