// فحص سندات القبض — يطبع أعداد وأشكال فقط (بدون مبالغ أو أسماء)
const SUB=process.env.DAFTRA_SUBDOMAIN, KEY=process.env.DAFTRA_API_KEY;
if(!SUB||!KEY){console.log('missing secrets');process.exit(1)}
const sub=SUB.trim().replace(/^https?:\/\//,'').split('.')[0];const base=`https://${sub}.daftra.com/api2`;
const H={apikey:KEY,Accept:'application/json'};
const get=async p=>{const r=await fetch(base+p,{headers:H});try{return await r.json()}catch(e){return null}};
function shape(o,d=0){if(o===null)return 'null';if(Array.isArray(o))return o.length?'['+shape(o[0],d)+'] x'+o.length:'[]';if(typeof o==='object'){if(d>4)return '{…}';return '{'+Object.keys(o).map(x=>x+':'+shape(o[x],d+1)).join(', ')+'}'}return typeof o}
const norm=s=>String(s||'').replace(/[إأآا]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/[^\p{L}\p{N}]/gu,'');
// العملاء
const cl=[];for(let p=1;p<=30;p++){const j=await get('/clients.json?limit=100&page='+p);const d=(j&&j.data)||[];d.forEach(x=>cl.push(x.Client));if(d.length<100)break}
const byName=new Map(cl.map(c=>[norm(c.business_name),c]));const nums=new Set(cl.map(c=>c.client_number));
console.log('clients total:',cl.length);
// السندات
const inc=[];for(let p=1;p<=5;p++){const j=await get('/incomes.json?limit=100&page='+p);const d=(j&&j.data)||[];d.forEach(x=>inc.push(x.Income));if(d.length<100)break}
const c={n:inc.length,client_id:0,vendor:0,vendorIsClient:0,noteHasNum:0,noteHasClientName:0,cats:new Set(),ja:new Set(),statuses:{},src:{}};
let adShape='';
for(const i of inc){if(i.client_id)c.client_id++;if(i.vendor&&i.vendor.trim())c.vendor++;if(byName.has(norm(i.vendor)))c.vendorIsClient++;
  const m=String(i.note||'').match(/\d{4,6}/g)||[];if(m.some(x=>nums.has(x.padStart(6,'0'))))c.noteHasNum++;
  const nn=norm(i.note);if(nn&&[...byName.keys()].some(k=>k.length>4&&nn.includes(k)))c.noteHasClientName++;
  c.cats.add(i.category);c.ja.add(i.journal_account_id);c.statuses[i.status]=(c.statuses[i.status]||0)+1;c.src[i.source_type||'none']=(c.src[i.source_type||'none']||0)+1;
  if(!adShape&&i.accounts_data){try{adShape=shape(JSON.parse(i.accounts_data))}catch(e){adShape='not json, len '+String(i.accounts_data).length}}}
console.log('incomes:',c.n,'| with client_id:',c.client_id,'| vendor filled:',c.vendor,'| vendor = client name:',c.vendorIsClient,'| note has client number:',c.noteHasNum,'| note has client name:',c.noteHasClientName);
console.log('distinct categories:',c.cats.size,'| distinct journal accounts:',c.ja.size,'| status:',JSON.stringify(c.status||c.statuses),'| source_type:',JSON.stringify(c.src));
console.log('accounts_data shape:',adShape);
// هل حساب الأستاذ مرتبط بالعميل؟
const j1=await get('/journal_accounts.json?limit=1');console.log('journal_accounts endpoint:',j1?shape(j1).slice(0,600):'no access');
const j2=await get('/receipts.json?limit=1');console.log('receipts endpoint:',j2?shape(j2).slice(0,300):'none');
