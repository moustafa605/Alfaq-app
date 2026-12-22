// فحص: الرصيد الافتتاحي للعميل متسجل فين في دفترة (أنواع وأعداد فقط)
const SUB=process.env.DAFTRA_SUBDOMAIN, KEY=process.env.DAFTRA_API_KEY;
const sub=SUB.trim().replace(/^https?:\/\//,'').split('.')[0];const base=`https://${sub}.daftra.com/api2`;
const get=async p=>{const r=await fetch(base+p,{headers:{apikey:KEY,Accept:'application/json'}});let j=null;try{j=await r.json()}catch(e){}return{s:r.status,j}};
const keys=o=>o&&typeof o==='object'?Object.keys(o).join(','):typeof o;
async function pages(path,key,max=80){const out=[];for(let p=1;p<=max;p++){const {s,j}=await get(path+(path.includes('?')?'&':'?')+'limit=100&page='+p);if(s!==200){console.log(path,'status',s);break}const d=(j&&j.data)||[];d.forEach(x=>out.push(x[key]||x));if(d.length<100)break}return out}
const inv=await pages('/invoices.json?recursive=1','Invoice');
const T={};inv.forEach(x=>{const k='type='+x.type;T[k]=(T[k]||0)+1});console.log('invoices',inv.length,JSON.stringify(T));
const op=inv.filter(x=>String(x.no)==='000119'||/افتتاح|opening/i.test(String(x.notes||'')+String(x.invoice_layout_id||'')));console.log('match 000119/افتتاح:',op.length);op.slice(0,3).forEach(x=>console.log(' type',x.type,'| date',x.date,'| hasClient',!!x.client_id,'| items',(x.InvoiceItem||[]).length,'| keys',keys(x).slice(0,600)));
// قيود الرصيد الافتتاحي
const {j:jr}=await get('/journals.json?limit=100&page=1');const js=((jr&&jr.data)||[]).map(x=>x.Journal||x).filter(x=>/افتتاح/.test(String(x.description||'')));
console.log('journals page1 with افتتاح:',js.length);js.slice(0,2).forEach(x=>console.log(' et',x.entity_type,'| eid?',!!x.entity_id,'| desc',String(x.description).slice(0,60),'| lines',(Array.isArray(x.JournalTransaction)?x.JournalTransaction:Object.values(x.JournalTransaction||{})).length));
if(js[0]&&js[0].entity_id){for(const ep of ['/invoices/'+js[0].entity_id+'.json','/invoice_payments/'+js[0].entity_id+'.json','/client_payments/'+js[0].entity_id+'.json']){const {s,j}=await get(ep);console.log(ep.split('/')[1],'→',s,j&&j.data?keys(j.data).slice(0,300):'')}}
