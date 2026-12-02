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
  const result=Number(value);
  return Number.isFinite(result)?result:null;
}
function compPrice(comp){return numeric(comp.record_type==='Sold'?comp.sale_price:comp.asking_price)}
function pricePerUnit(comp){
  const units=numeric(comp.units),price=compPrice(comp);
  return units>0&&price>0?price/units:null;
}
function locationWords(value){
  return String(value??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().match(/[a-z0-9]+/g)||[];
}
function matchesComp(comp,layer,options,now=new Date()){
  const sold=comp.record_type==='Sold';
  if(comp.record_type!==(layer==='sold'?'Sold':'For Sale'))return false;
  if(sold&&options.soldPeriod==='recent'){
    const date=comp.sale_date?new Date(comp.sale_date+'T00:00:00'):null;
    if(!(date&&date>=cutoffDate(now)&&date<=now))return false;
  }
  if(!sold&&options.listingStatus!=='all'&&archivedComp(comp,now)!==(options.listingStatus==='archive'))return false;
  if(options.type&&options.type!=='all'&&comp.property_type!==options.type)return false;
  const target=numeric(options.units),units=numeric(comp.units);
  const tolerance=Math.max(0,numeric(options.tolerance)??25);
  if(target>0&&(!(units>0)||Math.abs(units-target)>tolerance))return false;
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
  const target=numeric(options.units);
  const date=comp=>layer==='sold'?comp.sale_date||null:comp.first_seen||comp.last_verified||null;
  const byDistance=(a,b)=>compareNullable(a._distance,b._distance);
  const byDate=(a,b)=>compareNullable(date(a),date(b),-1);
  const unitGap=comp=>numeric(comp.units)>0?Math.abs(Number(comp.units)-target):null;
  const sorters={
    distance:byDistance,units:(a,b)=>target>0?compareNullable(unitGap(a),unitGap(b)):0,
    price:(a,b)=>compareNullable(compPrice(a),compPrice(b),-1),
    ppu:(a,b)=>compareNullable(pricePerUnit(a),pricePerUnit(b),-1),
    cap:(a,b)=>compareNullable(numeric(a.cap_rate),numeric(b.cap_rate),-1),date:byDate
  };
  const primary=sorters[options.sort]??(hasCenter?byDistance:byDate);
  return (a,b)=>primary(a,b)||(hasCenter?byDistance(a,b):0)||String(a.name).localeCompare(String(b.name))||String(a.id).localeCompare(String(b.id));
}
root.MarketData={coordinate,hasCoordinates,normalize,archivedComp,compMatches,cutoffDate,fetchAll,matchesComp,compareComps,pricePerUnit};
})(typeof globalThis!=='undefined'?globalThis:this);
