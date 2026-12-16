// AoN Rules 252, tables 12-1/2, and 254, table 12-5. Values are total XP, not individual awards.
export const ratings=[1/8,1/6,1/4,1/3,1/2,...Array.from({length:25},(_,i)=>i+1)];
export function crStep(cr:number) {
  const index=ratings.indexOf(cr);
  if (index<0) throw new RangeError("Invalid CR");
  return index-ratings.indexOf(1)+1;
}
const awards=[50,65,100,135,200,400,600,800,1200,1600,2400,3200,4800,6400,9600,12800,19200,
  25600,38400,51200,76800,102400,153600,204800,307200,409600,614400,819200,1228800,1638400];
const wealth={
  slow:[170,350,550,750,1000,1350,1750,2200,2850,3650,4650,6000,7750,10000,13000,16500,22000,28000,35000,44000],
  medium:[260,550,800,1150,1550,2000,2600,3350,4250,5450,7000,9000,11600,15000,19500,25000,32000,41000,53000,67000],
  fast:[400,800,1200,1700,2300,3000,3900,6000,6400,8200,10500,13500,17500,22000,29000,38000,48000,72000,79000,100000]
};
export const budgetFor=(cr:number|null,pace:keyof typeof wealth)=>cr===null?undefined:wealth[pace][cr-1];
export function xpFor(cr:number|null) {
  if (cr===null) return;
  return awards[ratings.findIndex(n=>Math.abs(n-cr)<0.00001)];
}
export function rate(party:(number|null)[],enemies:{cr:number|null;count:number}[]) {
  const apl=party.length && party.every(n=>n!=null && Number.isInteger(n) && n>0)?
    Math.round(party.reduce<number>((sum,n)=>sum+n!,0)/party.length)+(party.length>=6?1:party.length<=3?-1:0):null;
  let total=0;
  for (const enemy of enemies) {
    const xp=xpFor(enemy.cr);
    if (!xp || !Number.isSafeInteger(enemy.count) || enemy.count<1) return {apl,xp:null,cr:null,exact:false};
    total+=xp*enemy.count;
  }
  const index=awards.findIndex(n=>n>=total);
  return {apl,xp:total,cr:total && index>=0?ratings[index]:null,exact:awards[index]===total};
}
export function quantity(input:string,random=Math.random) {
  const match=/^([1-9]\d?)(?:d([1-9]\d?)([+-]\d{1,2})?)?$/i.exec(input);
  if (!match) throw new RangeError("1–64 / 1d4+1");
  const [,n,d,add]=match;
  const count=Number(n),faces=Number(d??1),bias=Number(add??0);
  if (count+bias<1 || count*faces+bias>64) throw new RangeError("1–64 / 1d4+1");
  if (!d) return count;
  return Array.from({length:count},()=>Math.floor(random()*faces)+1).reduce((a,b)=>a+b,bias);
}
