const english=new Intl.Collator("en",{numeric:true,sensitivity:"base"});
const roman=/\b(?=[IVXLCDM]+[)]?$)M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})(?=[)]?$)/;
const digits:Record<string,number>={I:1,V:5,X:10,L:50,C:100,D:500,M:1000};

// Convert a complete Roman suffix, including e.g. "Bag of Holding (Type IV)".
function key(name:string) {
  return name.normalize("NFKC").trim().replace(roman,value=>{
    let result=0;
    for (let i=0;i<value.length;i++) {
      const digit=digits[value[i]];
      result+=digit<digits[value[i+1]]?-digit:digit;
    }
    return String(result);
  });
}

export function naturalName(a:string,b:string):number {
  return english.compare(key(a),key(b));
}

export function firstCircle(bindings:readonly {book:string;level:number}[],book?:string) {
  let level=Infinity;
  for (const b of bindings) if (!book || b.book===book) level=Math.min(level,b.level);
  return level;
}
