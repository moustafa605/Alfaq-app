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
for(const p of ['/client_payments.json?limit=2','/incomes.json?limit=2','/invoice_payments.json?limit=2&include_starting_balance=1']){
  try{const j=await get(p);if(j){const s=shape(j);console.log(s.length>6000?s.slice(0,6000)+'…':s)}}catch(e){console.log('error',e.message)}}

// فحص حسابي بدون طباعة أرقام: هل صافي الأصناف = إجمالي الفاتورة؟
{const j=await get('/invoices.json?limit=30&recursive=1');const c={n:0,a:0,b:0,c:0,disc:0,adj:0,paid:0};
 for(const x of (j&&j.data)||[]){const I=x.Invoice,it=I.InvoiceItem||[];c.n++;const f=v=>+v||0;
  const sub=it.reduce((a,i)=>a+f(i.subtotal),0),cd=it.reduce((a,i)=>a+f(i.calculated_discount),0),tx=it.reduce((a,i)=>a+f(i.summary_tax1)+f(i.summary_tax2),0),qu=it.reduce((a,i)=>a+f(i.unit_price)*f(i.quantity),0);
  const T=f(I.summary_total),S=f(I.summary_subtotal);if(Math.abs(sub+tx-T)<0.05)c.a++;if(Math.abs(sub-cd+tx-T)<0.05)c.b++;if(Math.abs(qu-cd+tx-T)<0.05)c.c++;if(cd>0)c.disc++;if(f(I.adjustment_value))c.adj++;if(f(I.summary_paid))c.paid++}
 console.log('\n=== CHECK invoices:',c.n,'| sub+tax=total:',c.a,'| sub-disc+tax=total:',c.b,'| qty*price-disc+tax=total:',c.c,'| with item discount:',c.disc,'| with adjustment:',c.adj,'| with paid amount:',c.paid)}
{const j=await get('/clients.json?limit=100');const cats={};for(const x of (j&&j.data)||[]){const k=x.Client.category||'(بدون)';cats[k]=(cats[k]||0)+1}console.log('client categories (first 100):',JSON.stringify(cats))}
