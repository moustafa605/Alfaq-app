// فحص شكل بيانات دفترة — يطبع أسماء الحقول وأنواعها فقط (بدون قيم حساسة)
const SUB=process.env.DAFTRA_SUBDOMAIN, KEY=process.env.DAFTRA_API_KEY;
if(!SUB||!KEY){console.log('❌ missing secrets: DAFTRA_SUBDOMAIN / DAFTRA_API_KEY');process.exit(1)}
const sub=SUB.trim().replace(/^https?:\/\//,'').split('.')[0];let base=`https://${sub}.daftra.com/api2`;
const SAFE=new Set(['no','date','type','payment_status','draft','currency_code','item','unit','name','category','brand','payment_method','status','code']);
function shape(o,d=0,k=''){if(o===null)return 'null';if(Array.isArray(o))return o.length?'['+shape(o[0],d,k)+'] x'+o.length:'[]';
  if(typeof o==='object'){if(d>4)return '{…}';return '{'+Object.keys(o).map(x=>x+':'+shape(o[x],d+1,x)).join(', ')+'}'}
  if(SAFE.has(k))return JSON.stringify(String(o).slice(0,40));
  if(k==='client_number'||k==='no')return 'str(len '+String(o).length+')';
  return typeof o}
async function get(p){const r=await fetch(base+p,{headers:{apikey:KEY,Accept:'application/json'}});const t=await r.text();let j=null;try{j=JSON.parse(t)}catch(e){}
  console.log('\n=== '+p+' → HTTP '+r.status);if(!j){console.log('non-JSON:',t.slice(0,200));return null}return j}
{const r=await fetch(base+'/site_info.json',{headers:{apikey:KEY,Accept:'application/json'}}).catch(()=>null);if(!r||r.status===404){base=`https://${sub}.daftara.com/api2`}console.log('host:',base.replace(sub,'<sub>'))}
for(const p of ['/site_info.json','/invoices.json?limit=2&recursive=1','/invoice_payments.json?limit=2','/clients.json?limit=1','/products.json?limit=1','/credit_notes.json?limit=1&recursive=1','/stores.json?limit=5','/reports/warehouse_stock_balance']){
  try{const j=await get(p);if(j){const s=shape(j);console.log(s.length>6000?s.slice(0,6000)+'…':s)}}catch(e){console.log('error',e.message)}}
