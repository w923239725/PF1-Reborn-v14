type Ordered={sort?:number;id?:string};
export function byOrder(a:Ordered,b:Ordered) {
  const left=a.id??"",right=b.id??"";
  return (a.sort??0)-(b.sort??0) || (left<right?-1:left>right?1:0);
}
