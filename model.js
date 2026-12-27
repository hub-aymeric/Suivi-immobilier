/* V2.0 — schema, persistence and pure financial calculations. */
(function(root){
'use strict';
const VERSION=2, KEY='suiviImmoV1', DBNAME='suivi-immobilier', ENERGY='ABCDEFG'.split('');
const FIXED=[
 {key:'water',label:'Eau',unit:'€/mois'},
 {key:'electricity',label:'Électricité',unit:'€/mois'},
 {key:'gas',label:'Gaz',unit:'€/mois'},
 {key:'internet',label:'Internet',unit:'€/mois'},
 {key:'insurance',label:'Assurance habitation',unit:'€/mois'},
 {key:'tax',label:'Taxe foncière',unit:'€/an',annual:true},
 {key:'condo',label:'Charges de copropriété',unit:'€/an',annual:true},
 {key:'pno',label:'Assurance PNO (si applicable)',unit:'€/mois'},
 {key:'other',label:'Autres dépenses',unit:'€/mois'}
];
const CURRENT=FIXED.filter(f=>!['tax','condo','pno'].includes(f.key));
const FIN=[{key:'down',label:'Apport (€)',min:0,step:1},{key:'years',label:'Durée (années)',min:1,max:50,step:1},{key:'rate',label:'Taux d’emprunt (%)',min:0,max:100,step:.01},{key:'insurance',label:'Taux d’assurance (%)',min:0,max:100,step:.01}];
const clone=x=>JSON.parse(JSON.stringify(x));
const uid=()=>globalThis.crypto?.randomUUID?.()||'id-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
const txt=v=>typeof v==='string'?v:(typeof v==='number'?String(v):'');
const nullable=v=>v===null||v===undefined||String(v).trim()===''||!Number.isFinite(Number(String(v).replace(',','.')))||Number(String(v).replace(',','.'))<0?null:Number(String(v).replace(',','.'));
const zero=v=>nullable(v)??0;
const arr=v=>Array.isArray(v)?v:[];
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
const today=()=>{let d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const strlist=(x,fallback)=>{let a=Array.isArray(x)?x.flatMap(v=>txt(v).split(/\\n|\r?\n/)).map(v=>v.trim()).filter(Boolean):fallback;return [...new Set(a.length?a:fallback)]};
function base(){return {schemaVersion:VERSION,settings:{homeTypes:['Appartement','Maison'],kinds:['Ancien','Neuf'],rates:{Ancien:8,Neuf:2.5},maintenance:[0,.5,1],finance:{down:0,years:25,rate:null,insurance:null},current:{rent:null,mode:'total',total:null,details:{}}},listings:[],comments:[],notes:'',lastBackup:null};}
function coords(v){let la=Number(v?.lat),ln=Number(v?.lng);return v&&v.lat!==null&&v.lng!==null&&Number.isFinite(la)&&Number.isFinite(ln)&&Math.abs(la)<=90&&Math.abs(ln)<=180?{lat:la,lng:ln}:null}
function newListing(){return {id:uid(),date:today(),location:'',city:'',postal:'',insee:'',coords:null,homeType:'',kind:'Ancien',year:null,levels:null,rooms:null,area:null,land:null,energy:'',price:null,tax:null,charges:null,electricity:null,energyCost:null,parking:'',other:'',url:'',fixed:{},maintenance:null,finance:Object.fromEntries(FIN.map(f=>[f.key,{useDefault:true,value:null}])),created:new Date().toISOString()}}
function normListing(input){let x=obj(input),d=newListing();for(let k of ['id','date','location','city','postal','insee','homeType','kind','energy','parking','other','url','created'])if(x[k]!==undefined)d[k]=txt(x[k]);if(!d.id)d.id=uid();if(!/^\d{4}-\d{2}-\d{2}$/.test(d.date))d.date=today();if(!ENERGY.includes(d.energy))d.energy='';d.coords=coords(x.coords);for(let k of ['year','levels','rooms','area','land','price','tax','charges','electricity','energyCost','maintenance'])d[k]=nullable(x[k]);for(let f of FIXED)d.fixed[f.key]=nullable(x.fixed?.[f.key]);for(let f of FIN){let p=obj(x.finance?.[f.key]);d.finance[f.key]={useDefault:p.useDefault!==false,value:nullable(p.value)}}return d}
function normComment(c,listingId){return {id:txt(c?.id)||uid(),listingId:txt(listingId??c?.listingId),at:typeof c?.at==='string'&&!isNaN(Date.parse(c.at))?c.at:new Date().toISOString(),text:txt(c?.text),updatedAt:typeof c?.updatedAt==='string'?c.updatedAt:null}}
function normalize(input){
 if(!input||typeof input!=='object'||!Array.isArray(input.listings))throw Error('Sauvegarde invalide : liste des annonces absente.');
 if(input.schemaVersion!==undefined&&(!Number.isInteger(input.schemaVersion)||input.schemaVersion<1||input.schemaVersion>VERSION))throw Error('Version de données non prise en charge. Conserve ce fichier et utilise la version correspondante.');
 let d=base(),s=obj(input.settings);
 d.settings.homeTypes=strlist(s.homeTypes??input.typesLogement,d.settings.homeTypes);
 d.settings.kinds=strlist(s.kinds??input.typesBien,d.settings.kinds);
 // Ancien and Neuf are always valid acquisition categories; custom types have their own rate.
 for(let k of ['Ancien','Neuf'])if(!d.settings.kinds.includes(k))d.settings.kinds.push(k);
 let rates=obj(s.rates??input.rates);
 d.settings.rates=Object.fromEntries([...new Set([...d.settings.kinds,...Object.keys(rates)])].map(k=>[k,nullable(Object.hasOwn(rates,k)?rates[k]:d.settings.rates[k])]));
 let maintenance=Array.isArray(s.maintenance)?s.maintenance.map(nullable).filter(v=>v!==null&&v<=100):d.settings.maintenance;
 d.settings.maintenance=[...new Set(maintenance.length?maintenance:[0,.5,1])].sort((a,b)=>a-b);
 for(let f of FIN)if(Object.hasOwn(obj(s.finance),f.key))d.settings.finance[f.key]=nullable(s.finance[f.key]);
 let cur=obj(s.current);d.settings.current={rent:nullable(cur.rent),mode:cur.mode==='details'?'details':'total',total:nullable(cur.total),details:Object.fromEntries(CURRENT.map(f=>[f.key,nullable(cur.details?.[f.key])]))};
 let used=new Set();for(let raw of input.listings){if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Annonce invalide dans la sauvegarde.');let x=normListing(raw);if(used.has(x.id))throw Error('Identifiants d’annonces en double.');used.add(x.id);d.listings.push(x);for(let c of arr(raw.comments))d.comments.push(normComment(c,x.id));}
 for(let c of arr(input.comments))if(used.has(c?.listingId))d.comments.push(normComment(c));
 let seen=new Set();d.comments=d.comments.filter(c=>c.text.trim()&&!seen.has(c.id)&&seen.add(c.id));d.notes=txt(input.notes);d.lastBackup=typeof input.lastBackup==='string'&&!isNaN(Date.parse(input.lastBackup))?input.lastBackup:null;
 return d;
}
function locationName(x){return x.location||x.city||'Lieu non renseigné'}
function locationKey(x){return x.insee?'insee:'+x.insee:(x.city||x.location||'Lieu non renseigné').trim().toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s*\(?\d{5}\)?\s*/g,' ').trim()}
function locationGroup(x){return x.city||x.location||'Lieu non renseigné'}
function effective(x,s,key){let f=x.finance?.[key];return nullable(f?.useDefault===false?f.value:s.finance[key])}
function current(s){let c=s.current,values=CURRENT.map(f=>nullable(c.details?.[f.key]));let fixed=c.mode==='details'?(values.some(v=>v!==null)?values.reduce((a,b)=>a+(b??0),0):null):nullable(c.total),rent=nullable(c.rent);return {rent,fixed,total:rent===null||fixed===null?null:rent+fixed}}
function calculate(x,s){
 const price=nullable(x.price),area=nullable(x.area),rate=Object.hasOwn(s.rates,x.kind)?nullable(s.rates[x.kind]):null,fees=price===null||rate===null?null:price*rate/100,acquisition=fees===null?null:price+fees;
 const sqm=price!==null&&area>0?price/area:null;
 const expenses=FIXED.map(f=>({key:f.key,label:f.label,value:nullable(x.fixed?.[f.key])===null?null:zero(x.fixed?.[f.key])/(f.annual?12:1)}));
 const maintenance=nullable(x.maintenance),maintenanceMonthly=maintenance===0?0:maintenance!==null&&price!==null?price*maintenance/1200:null;
 expenses.push({key:'maintenance',label:'Provision entretien',value:maintenanceMonthly});
 const fixed=expenses.some(e=>e.value!==null)?expenses.reduce((sum,e)=>sum+(e.value??0),0):null;
 const fixedIncomplete=expenses.some(e=>e.value===null);
 const down=effective(x,s,'down'),years=effective(x,s,'years'),interest=effective(x,s,'rate'),insuranceRate=effective(x,s,'insurance');
 const principal=acquisition===null||down===null?null:Math.max(0,acquisition-down);
 let payment=null,insurance=null;
 if(principal===0){payment=0;insurance=0}
 else if(principal!==null){if(years!==null&&years>0&&interest!==null){const n=Math.round(years*12),r=interest/1200;payment=n>0?(r===0?principal/n:principal*r/(-Math.expm1(-n*Math.log1p(r)))):null;}if(insuranceRate!==null)insurance=principal*insuranceRate/1200;}
 const credit=payment===null||insurance===null?null:payment+insurance;
 const total=fixed===null||credit===null?null:fixed+credit,ref=current(s),delta=(a,b)=>a===null||b===null?null:a-b;
 return {price,area,rate,fees,acquisition,sqm,expenses,maintenance,maintenanceMonthly,fixed,fixedIncomplete,down,years,interest,insuranceRate,principal,payment,insurance,credit,total,ref,deltaFixed:delta(fixed,ref.fixed),deltaCredit:delta(credit,ref.rent),deltaTotal:delta(total,ref.total)};
}
let idb=null;
function openDB(){return new Promise((resolve,reject)=>{let r=indexedDB.open(DBNAME,1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('state'))r.result.createObjectStore('state')};r.onsuccess=()=>{idb=r.result;idb.onversionchange=()=>idb.close();resolve(idb)};r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Ferme les autres fenêtres de l’application et réessaie.'))})}
function readDB(){return new Promise((resolve,reject)=>{let t=idb.transaction('state','readonly'),r=t.objectStore('state').get('main');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
function saveDB(state){return new Promise((resolve,reject)=>{let t=idb.transaction('state','readwrite');t.objectStore('state').put(clone(state),'main');t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error('Écriture annulée'))})}
async function loadDB(){
 await openDB();let existing=await readDB();if(existing!==undefined){let normal=normalize(existing);if(existing.schemaVersion!==VERSION)await saveDB(normal);return normal}
 // V1 is left untouched for recovery/rollback. This migration runs only when no V2 state exists.
 let raw=localStorage.getItem(KEY);let state=raw?normalize(JSON.parse(raw)):base();await saveDB(state);return state;
}
let api={VERSION,ENERGY,FIXED,CURRENT,FIN,base,normalize,newListing,clone,uid,nullable,zero,today,locationName,locationKey,locationGroup,current,calculate,effective,loadDB,saveDB,coords};root.Immo=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
