(function(root){
'use strict';
function coordinate(v){return v==null||String(v).trim()===''?null:Number(v)}
function hasCoordinates(p){const lat=coordinate(p.latitude),lng=coordinate(p.longitude);return lat!==null&&lng!==null&&Number.isFinite(lat)&&Number.isFinite(lng)&&lat>=25&&lat<=37&&lng>=-107&&lng<=-93}
function normalize(items){return items.map(p=>({...p,latitude:coordinate(p.latitude),longitude:coordinate(p.longitude)}))}
function cutoffDate(now=new Date()){const year=now.getFullYear(),month=now.getMonth()-18;const last=new Date(year,month+1,0).getDate();return new Date(year,month,Math.min(now.getDate(),last))}
function archivedComp(p,now=new Date()){if(p.record_type==='Sold'){const d=/^\d{4}-\d{2}-\d{2}$/.test(p.sale_date||'')?new Date(p.sale_date+'T00:00:00'):null;return !(Number(p.sale_price)>0&&d&&d>=cutoffDate(now)&&d<=now)}return /sold|closed|off[\s-]*market|withdrawn|cancelled|canceled|expired/i.test(p.listing_status||'')}
function compMatches(p,filter='all',now=new Date()){if(filter==='archive')return archivedComp(p,now);return !archivedComp(p,now)&&(filter==='all'||p.record_type===filter)}
async function fetchAll(fetcher,url,headers,pageSize=500){let all=[],offset=0,total=null;for(let page=0;page<10000;page++){const u=new URL(url);u.searchParams.set('order','id.asc');u.searchParams.set('offset',String(offset));u.searchParams.set('limit',String(pageSize));const r=await fetcher(u.toString(),{headers:{...headers,Prefer:'count=exact'},cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);const rows=await r.json();if(!Array.isArray(rows))throw Error('Invalid record response');const range=r.headers.get('content-range');const match=range&&range.match(/\/(\d+)$/);if(match){const next=Number(match[1]);if(total!==null&&total!==next)throw Error('Dataset changed while loading; refresh again');total=next}if(!rows.length){if(total!==null&&all.length!==total)throw Error('Incomplete record response');return normalize(all)}all.push(...rows);offset+=rows.length;if(new Set(all.map(p=>p.id)).size!==all.length)throw Error('Repeated records while paging; refresh again');if(total!==null&&all.length>=total){if(all.length!==total)throw Error('Record count mismatch');return normalize(all)}}throw Error('Record pagination limit reached')}

function numeric(value){
  if(value==null||String(value).trim()==='')return null;
  const result=Number(String(value).replace(/[$,%\s]/g,''));
  return Number.isFinite(result)?result:null;
}
function compPrice(comp){return numeric(comp.record_type==='Sold'?comp.sale_price:comp.asking_price)}
function pricePerUnit(comp){
  const units=numeric(comp.units),price=compPrice(comp);
  return units>0&&price>0?price/units:null;
}
function pricePerAcre(comp){
  const acres=numeric(comp.acreage),price=compPrice(comp);
  return acres>0&&price>0?price/acres:null;
}
function locationWords(value){
  return String(value??'').normalize('NFKD').replace(/[̀-ͯ]/g,'').toLowerCase().match(/[a-z0-9]+/g)||[];
}
const PARK_TYPES=['RV Park','Mobile Home Park','Mixed RV/MH'];
function monthsAgo(now,months){const d=new Date(now.getFullYear(),now.getMonth()-months,1);const last=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();d.setDate(Math.min(now.getDate(),last));return d}
/* Subject-property bounds, mirroring the owner's Excel comp calculator (units 0.5x-2x, land 0.5x-3x). */
function subjectBounds(options){
  const units=numeric(options.units),acres=numeric(options.acres);
  const ul=numeric(options.unitLow)??0.5,uh=numeric(options.unitHigh)??2;
  const al=numeric(options.acreLow)??0.5,ah=numeric(options.acreHigh)??3;
  return {
    units:units>0?units:null,acres:acres>0?acres:null,
    unitMin:units>0?units*Math.min(ul,uh):null,unitMax:units>0?units*Math.max(ul,uh):null,
    acreMin:acres>0?acres*Math.min(al,ah):null,acreMax:acres>0?acres*Math.max(al,ah):null
  };
}
/* Excel scoring: 1 pt units in range (2 pts when subject acreage is blank), 1 pt land in range, 1 pt NOI or cap rate.
   Strong = priced and 3/3; Possible = priced and 2/3; Watch = no price but 3/3. */
function compScore(comp,options){
  const b=subjectBounds(options);
  if(!b.units)return null;
  const units=numeric(comp.units),acres=numeric(comp.acreage);
  const unitsIn=units>0&&units>=b.unitMin&&units<=b.unitMax;
  let score=unitsIn?(b.acres?1:2):0;
  const acresIn=b.acres?(acres>0&&acres>=b.acreMin&&acres<=b.acreMax):null;
  if(acresIn)score+=1;
  const income=numeric(comp.noi)>0||numeric(comp.cap_rate)>0;
  if(income)score+=1;
  const priced=compPrice(comp)>0;
  /* Sales sheet: needs a recorded price for Strong/Possible; unpriced 3/3 = Watch. On-market sheet: score only. */
  const rating=comp.record_type!=='Sold'?(score>=3?'Strong':score===2?'Possible':null):priced&&score>=3?'Strong':priced&&score===2?'Possible':!priced&&score>=3?'Watch':null;
  return {score,max:3,unitsIn,acresIn,income,priced,rating};
}
function matchesComp(comp,layer,options,now=new Date()){
  const sold=comp.record_type==='Sold';
  if(comp.record_type!==(layer==='sold'?'Sold':'For Sale'))return false;
  if(sold&&options.soldPeriod&&options.soldPeriod!=='all'){
    const months=options.soldPeriod==='recent'?18:Number(options.soldPeriod);
    const date=comp.sale_date?new Date(comp.sale_date+'T00:00:00'):null;
    const from=months===18?cutoffDate(now):monthsAgo(now,months);
    if(!(date&&date>=from&&date<=now))return false;
  }
  if(!sold&&options.listingStatus&&options.listingStatus!=='all'&&archivedComp(comp,now)!==(options.listingStatus==='archive'))return false;
  const type=options.type||'all';
  if(type==='parks'){if(!PARK_TYPES.includes(comp.property_type))return false}
  else if(type!=='all'&&comp.property_type!==type)return false;
  const price=compPrice(comp);
  if(options.pricedOnly&&!(price>0))return false;
  const pmin=numeric(options.priceMin),pmax=numeric(options.priceMax);
  if(pmin!=null&&!(price>=pmin))return false;
  if(pmax!=null&&!(price>0&&price<=pmax))return false;
  const capMin=numeric(options.capMin);
  if(capMin!=null&&!(numeric(comp.cap_rate)>=capMin))return false;
  const b=subjectBounds(options);
  if(b.units){
    const units=numeric(comp.units);
    if(units>0){if(units<b.unitMin||units>b.unitMax)return false}
    else if(!options.includeUnknownUnits)return false;
  }else{
    const target=numeric(options.target),units=numeric(comp.units);
    const tolerance=Math.max(0,numeric(options.tolerance)??25);
    if(target>0&&(!(units>0)||Math.abs(units-target)>tolerance))return false;
  }
  if(options.rating&&options.rating!=='all'&&b.units){
    const r=(compScore(comp,options)||{}).rating;
    if(options.rating==='strong'&&r!=='Strong')return false;
    if(options.rating==='possible'&&!(r==='Strong'||r==='Possible'))return false;
    if(options.rating==='any'&&!r)return false;
  }
  const words=locationWords(options.location);
  if(!words.length)return true;
  const address=locationWords([comp.address,comp.city,comp.county,'TX','Texas',comp.county?'County':''].join(' '));
  return words.every(word=>address.some(part=>part===word||(!/^\d+$/.test(word)&&part.startsWith(word))));
}
function compareNullable(a,b,direction=1){
  if(a==null)return b==null?0:1;
  if(b==null)return -1;
  return (a===b?0:a<b?-1:1)*direction;
}
function compareComps(layer,options,hasCenter){
  const b=subjectBounds(options);
  const target=b.units??numeric(options.target)??numeric(options.units);
  const date=comp=>layer==='sold'?comp.sale_date||null:comp.first_seen||comp.last_verified||null;
  const flip=options.dir==='asc'?-1:1; /* default directions below are "natural"; asc/desc toggle reverses them */
  const byDistance=(a,b)=>compareNullable(a._distance,b._distance);
  const unitGap=comp=>numeric(comp.units)>0&&target>0?Math.abs(Number(comp.units)-target):null;
  const score=comp=>{const s=compScore(comp,options);return s?s.score+(s.priced?.5:0):null};
  const sorters={
    distance:(a,b)=>compareNullable(a._distance,b._distance,flip),
    units:(a,b)=>target>0?compareNullable(unitGap(a),unitGap(b),flip):compareNullable(numeric(a.units),numeric(b.units),-flip),
    unitcount:(a,b)=>compareNullable(numeric(a.units),numeric(b.units),-flip),
    price:(a,b)=>compareNullable(compPrice(a),compPrice(b),-flip),
    ppu:(a,b)=>compareNullable(pricePerUnit(a),pricePerUnit(b),-flip),
    ppa:(a,b)=>compareNullable(pricePerAcre(a),pricePerAcre(b),-flip),
    cap:(a,b)=>compareNullable(numeric(a.cap_rate),numeric(b.cap_rate),-flip),
    acres:(a,b)=>compareNullable(numeric(a.acreage),numeric(b.acreage),-flip),
    date:(a,b)=>compareNullable(date(a),date(b),-flip),
    score:(a,b)=>compareNullable(score(a),score(b),-flip),
    name:(a,b)=>String(a.name).localeCompare(String(b.name))*-flip
  };
  const fallback=b.units?sorters.score:hasCenter?byDistance:sorters.date;
  const primary=sorters[options.sort]??fallback;
  return (a,b)=>primary(a,b)||(hasCenter?byDistance(a,b):0)||String(a.name).localeCompare(String(b.name))||String(a.id).localeCompare(String(b.id));
}
function median(values){
  const a=values.filter(v=>v!=null&&Number.isFinite(v)&&v>0).sort((x,y)=>x-y);
  if(!a.length)return null;
  const m=Math.floor(a.length/2);
  return a.length%2?a[m]:(a[m-1]+a[m])/2;
}
function summarizeComps(list,options={}){
  const prices=list.map(compPrice),ppu=list.map(pricePerUnit),ppa=list.map(pricePerAcre);
  const caps=list.map(c=>numeric(c.cap_rate)),units=list.map(c=>numeric(c.units));
  const pricedPrices=prices.filter(v=>v>0);
  const out={
    count:list.length,priced:pricedPrices.length,
    medianPrice:median(prices),medianPpu:median(ppu),medianPpa:median(ppa),medianCap:median(caps),medianUnits:median(units),
    minPpu:Math.min(...ppu.filter(v=>v>0))||null,maxPpu:Math.max(...ppu.filter(v=>v>0))||null,
    ppuCount:ppu.filter(v=>v>0).length,capCount:caps.filter(v=>v>0).length,
    totalVolume:pricedPrices.reduce((n,v)=>n+v,0)
  };
  if(!Number.isFinite(out.minPpu))out.minPpu=null;
  if(!Number.isFinite(out.maxPpu))out.maxPpu=null;
  const b=subjectBounds(options),noi=numeric(options.noi);
  out.impliedByPpu=b.units&&out.medianPpu?b.units*out.medianPpu:null;
  out.impliedByCap=noi>0&&out.medianCap?noi/(out.medianCap/100):null;
  out.ratings=b.units?list.reduce((acc,c)=>{const r=(compScore(c,options)||{}).rating;if(r)acc[r]=(acc[r]||0)+1;return acc},{}):null;
  return out;
}
root.MarketData={coordinate,hasCoordinates,normalize,archivedComp,compMatches,cutoffDate,fetchAll,matchesComp,compareComps,pricePerUnit,pricePerAcre,compPrice,compScore,subjectBounds,summarizeComps,median,PARK_TYPES};
})(typeof globalThis!=='undefined'?globalThis:this);
