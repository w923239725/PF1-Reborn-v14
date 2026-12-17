export function rollImage(hit:boolean,margin:number,count:number,die?:number,attackDie?:number) {
  if (!Number.isInteger(count) || count<0 || count>8) throw new RangeError("Invalid image count");
  if (!count || attackDie===1) return false;
  if (!hit) return margin<0 && margin>=-5;
  if (!Number.isInteger(die) || die===undefined || die<1 || die>count+1) throw new RangeError("Invalid image draw");
  return die!==1;
}
