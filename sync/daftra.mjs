// مزامنة دفترة → Firestore (app/dftr_*). لا يطبع أي بيانات، أعداد فقط.
import admin from 'firebase-admin';
const SUB=process.env.DAFTRA_SUBDOMAIN,KEY=process.env.DAFTRA_API_KEY,SA=process.env.FIREBASE_SA;
if(!SUB||!KEY||!SA){console.log('missing secrets');process.exit(1)}
admin.initializeApp({credential:admin.credential.cert(JSON.parse(SA))});const db=admin.firestore();
const sub=SUB.trim().replace(/^https?:\/\//,'').split('.')[0];const base=`https://${sub}.daftra.com/api2`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function get(p,tries=3){for(let i=0;i<tries;i++){try{const r=await fetch(base+p,{headers:{apikey:KEY,Accept:'application/json'}});if(r.status===429||r.status>=500){await sleep(2000*(i+1));continue}if(r.status!==200)return{err:r.status};return await r.json()}catch(e){await sleep(1500)}}return{err:'net'}}
async function all(path,key,stop){const out=[];for(let p=1;p<=300;p++){const j=await get(path+(path.includes('?')?'&':'?')+'limit=100&page='+p);if(j.err){if(p===1)throw new Error(path+' '+j.err);break}const d=(j.data||[]).map(x=>x[key]||x);out.push(...d);if(stop&&d.length&&d.every(stop))break;if(d.length<100||!(j.pagination&&j.pagination.next))break}return out}
const f=v=>+v||0,R2=v=>Math.round(v*100)/100,ym=d=>String(d).slice(0,7);
const today=new Date().toISOString().slice(0,10);
const FROM=(process.env.FROM||'').match(/^\d{4}-\d{2}-\d{2}$/)?process.env.FROM:new Date(Date.now()-120*864e5).toISOString().slice(0,10);
const errs=[];const N={};
// العملاء
const cli=await all('/clients.json','Client');const C={},byId={};
cli.forEach(c=>{const num=String(c.client_number||'').padStart(6,'0');byId[String(c.id)]=num;C[num]={n:(c.business_name||((c.first_name||'')+' '+(c.last_name||''))).trim(),cat:c.category||''}});N.cli=cli.length;
// الفواتير
const items=x=>(x.InvoiceItem||[]).map(i=>{const q=f(i.quantity),u=f(i.unit_price),disc=f(i.calculated_discount),tx=f(i.summary_tax1)+f(i.summary_tax2);return[i.item||'',q,u,R2(q*u-disc),R2(tx)]});
const docs={};const push=(m,k,v)=>{(docs[m]=docs[m]||{inv:[],pay:[]})[k].push(v)};
const inv=await all('/invoices.json?recursive=1&date_from='+FROM,'Invoice');
inv.filter(x=>x.draft!=='1'&&x.date>=FROM).forEach(x=>push(ym(x.date),'inv',{no:x.no,d:x.date,num:byId[String(x.client_id)]||'',cn:x.client_business_name||'',it:items(x),t:f(x.summary_total)}));N.inv=inv.length;
async function returns(path,key,label){let L=[];try{L=await all(path+'?recursive=1','')}catch(e){errs.push(label+':'+e.message);return 0}
  let n=0;for(const w of L){const x=w[key]||w;if(!x||x.date<FROM||x.draft==='1')continue;let it=items(x);if(!it.length){const j=await get(path.replace('.json','')+'/'+x.id+'.json');const y=j&&j.data&&(j.data[key]||j.data);if(y)it=items(y)}
    push(ym(x.date),'inv',{no:x.no,d:x.date,num:byId[String(x.client_id)]||'',cn:x.client_business_name||'',it:it.map(([p,q,u,nn,tx])=>[p,-q,u,-nn,-tx]),t:-f(x.summary_total),r:label});n++}return n}
N.cn=await returns('/credit_notes.json','CreditNote','إشعار دائن');
N.rr=await returns('/refund_receipts.json','RefundReceipt','فاتورة مرتجعة');
// السندات (التحصيل) — مربوطة بحساب العميل في شجرة الحسابات
const jaRef=db.doc('app/dftr_ja');const jaSnap=await jaRef.get();const JA=jaSnap.exists?(jaSnap.data().m||{}):{};let jaNew=0;
let incs=[];try{incs=await all('/incomes.json','Income')}catch(e){errs.push('incomes:'+e.message)}
let np=0,nNo=0;for(const i of incs){if(!i.date||i.date<FROM||i.status!=='issued')continue;const ja=String(i.journal_account_id||'');
  if(ja&&JA[ja]===undefined){const j=await get('/journal_accounts/'+ja+'.json');const a=j&&j.data&&(j.data.JournalAccount||j.data);JA[ja]=a&&a.entity_id&&(!a.entity_type||/client/i.test(a.entity_type))&&byId[String(a.entity_id)]?byId[String(a.entity_id)]:'';jaNew++}
  const num=(ja&&JA[ja])||'';if(!num){nNo++;continue}
  push(ym(i.date),'pay',{id:String(i.id),d:i.date,num,amt:f(i.amount),by:i.category||'',no:i.expense_number||'',at:Date.parse(String(i.modified||i.created||i.date).replace(' ','T'))||Date.parse(i.date)});np++}
N.pay=np;N.payNoClient=nNo;if(jaNew)await jaRef.set({m:JA});
// المخزون
let st={};try{(await all('/stores.json','Store')).forEach(s=>{st[String(s.id)]=s.name})}catch(e){errs.push('stores:'+e.message)}
let prod=[];try{prod=(await all('/products.json','Product')).filter(p=>p.deactivate!=='1'&&p.type!=='2').map(p=>{const s={};(p.ProductStock||[]).forEach(x=>{if(f(x.balance))s[String(x.store_id)]=f(x.balance)});return{n:p.name,code:p.product_code||'',bal:f(p.stock_balance),s,track:p.track_stock==='1'}})}catch(e){errs.push('products:'+e.message)}
N.prod=prod.length;
// الكتابة
const months=[];for(let d=new Date(FROM.slice(0,7)+'-01');ym(d.toISOString())<=ym(today);d.setMonth(d.getMonth()+1))months.push(ym(d.toISOString()));
const B=db.batch();
months.forEach(m=>{const x=docs[m]||{inv:[],pay:[]};B.set(db.doc('app/dftr_inv_'+m),{list:x.inv});B.set(db.doc('app/dftr_pay_'+m),{list:x.pay});
  // التحصيل ينزل مباشرة على حسابات العملاء (يقرأه التطبيق مع باقي الحركات)
  const ev={};x.pay.forEach(p=>{ev['df'+p.id]={id:'df'+p.id,k:'pay',c:p.num,amt:p.amt,d:p.d,meth:'دفترة',note:'سند قبض'+(p.no?' '+p.no:'')+(p.by?' — '+p.by:''),src:'daftra',by:'daftra',at:p.at||0}});
  B.set(db.doc('ev/daftra_'+m),{m:ev})});
B.set(db.doc('app/dftr_cli'),{m:C});B.set(db.doc('app/dftr_prod'),{list:prod,stores:st});
const meta=(await db.doc('app/dftr_meta').get()).data()||{};const allM=[...new Set((meta.months||[]).concat(months))].sort();
B.set(db.doc('app/dftr_meta'),{at:Date.now(),from:FROM,months:allM,n:N,err:errs});
await B.commit();
console.log('ok',JSON.stringify(N),'months',months.length,'errors',errs.length?errs.join(' | '):'none');
