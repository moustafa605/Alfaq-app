// مزامنة دفترة → Firestore (app/dftr_*). لا يطبع أي بيانات، أعداد فقط.
import admin from 'firebase-admin';
const SUB=process.env.DAFTRA_SUBDOMAIN,KEY=process.env.DAFTRA_API_KEY,SA=process.env.FIREBASE_SA;
if(!SUB||!KEY||!SA){console.log('missing secrets');process.exit(1)}
admin.initializeApp({credential:admin.credential.cert(JSON.parse(SA))});const db=admin.firestore();
const sub=SUB.trim().replace(/^https?:\/\//,'').split('.')[0];const base=`https://${sub}.daftra.com/api2`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function get(p,tries=3){for(let i=0;i<tries;i++){try{const r=await fetch(base+p,{headers:{apikey:KEY,Accept:'application/json'}});if(r.status===429||r.status>=500){await sleep(2000*(i+1));continue}if(r.status!==200)return{err:r.status};return await r.json()}catch(e){await sleep(1500)}}return{err:'net'}}
async function all(path,key,stop){const out=[];let prev=null;for(let p=1;p<=300;p++){const j=await get(path+(path.includes('?')?'&':'?')+'limit=100&page='+p);if(j.err){if(p===1)throw new Error(path+' '+j.err);break}const d=(j.data||[]).map(x=>x[key]||x);const k0=JSON.stringify(d[0]&&d[0].id);if(p>1&&k0===prev)break;prev=k0;out.push(...d);if(stop&&d.length&&d.every(stop))break;if(d.length<100||(j.pagination&&j.pagination.next===null))break}return out}
const f=v=>+v||0,R2=v=>Math.round(v*100)/100,ym=d=>String(d).slice(0,7);
const today=new Date().toISOString().slice(0,10);
const QUICK=process.env.MODE==='quick';
const FROM=(process.env.FROM||'').match(/^\d{4}-\d{2}-\d{2}$/)?process.env.FROM:QUICK?(()=>{const d=new Date();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()-1);return d.toISOString().slice(0,10)})():'2000-01-01';
const errs=[];const N={};
// العملاء
const cli=await all('/clients.json','Client');const C={},byId={};
cli.forEach(c=>{const num=String(c.client_number||'').padStart(6,'0');byId[String(c.id)]=num;C[num]={n:(c.business_name||((c.first_name||'')+' '+(c.last_name||''))).trim(),cat:c.category||''}});N.cli=cli.length;{const K={};cli.forEach(c=>Object.keys(c).forEach(k=>{if(/start|open|balance/i.test(k)&&f(c[k]))K[k]=(K[k]||0)+1}));N.cliOpen=K}
// الفواتير
const items=x=>(x.InvoiceItem||[]).map(i=>{const q=f(i.quantity),u=f(i.unit_price),disc=f(i.calculated_discount),tx=f(i.summary_tax1)+f(i.summary_tax2);return[i.item||'',q,u,R2(q*u-disc),R2(tx),String(i.product_id||'')]});
const IDS={inv:new Set(),cn:new Set(),rr:new Set(),inc:new Set()};
const sum={},first={};
const docs={};const push=(m,k,v)=>{const x=docs[m]=docs[m]||{inv:[],pay:[],own:[]};(x[k]=x[k]||[]).push(v)};
const inv=await all('/invoices.json?recursive=1&date_from='+FROM,'Invoice');
const SP={};inv.forEach(x=>{const n=byId[String(x.client_id)],sp=String(x.sales_person_id||'');if(n&&sp&&sp!=='0'){const o=SP[n]=SP[n]||{};o[sp]=(o[sp]||0)+1}});
Object.entries(SP).forEach(([n,o])=>{if(C[n])C[n].sp=Object.entries(o).sort((a,b)=>b[1]-a[1])[0][0]});
inv.forEach(x=>IDS.inv.add(String(x.id)));
inv.filter(x=>x.draft!=='1'&&x.date>=FROM).forEach(x=>push(ym(x.date),'inv',{id:'df'+x.id,sp:String(x.sales_person_id||''),no:x.no,d:x.date,num:byId[String(x.client_id)]||'',cn:x.client_business_name||'',it:items(x),t:f(x.summary_total)}));N.inv=inv.length;
async function returns(path,key,label){let L=[];try{L=await all(path+'?recursive=1','')}catch(e){errs.push(label+':'+e.message);return 0}
  let n=0;for(const w of L){const x=w[key]||w;if(x)IDS[label==='إشعار دائن'?'cn':'rr'].add(String(x.id));if(!x||x.date<FROM||x.draft==='1')continue;let it=items(x);if(!it.length){const j=await get(path.replace('.json','')+'/'+x.id+'.json');const y=j&&j.data&&(j.data[key]||j.data);if(y)it=items(y)}
    push(ym(x.date),'inv',{id:(label==='إشعار دائن'?'dfc':'dfr')+x.id,sp:String(x.sales_person_id||''),no:x.no,d:x.date,num:byId[String(x.client_id)]||'',cn:x.client_business_name||'',it:it.map(([p,q,u,nn,tx,pid])=>[p,-q,u,-nn,-tx,pid]),t:-f(x.summary_total),r:label});n++}return n}
N.cn=await returns('/credit_notes.json','CreditNote','إشعار دائن');
N.rr=await returns('/refund_receipts.json','RefundReceipt','فاتورة مرتجعة');
// السندات (التحصيل) — مربوطة بحساب العميل في شجرة الحسابات
const jaRef=db.doc('app/dftr_ja');const jaSnap=await jaRef.get();const JA=jaSnap.exists?(jaSnap.data().m||{}):{};let jaNew=0;
let incs=[];try{incs=await all('/incomes.json','Income')}catch(e){errs.push('incomes:'+e.message)}
incs.forEach(i=>IDS.inc.add(String(i.id)));
const JAN={};let nOwn=0;let np=0,nNo=0;for(const i of incs){if(!i.date||i.date<FROM||i.status!=='issued')continue;const ja=String(i.journal_account_id||'');
  if(ja&&JA[ja]===undefined){const j=await get('/journal_accounts/'+ja+'.json');const a=j&&j.data&&(j.data.JournalAccount||j.data);JA[ja]=a&&a.entity_id&&(!a.entity_type||/client/i.test(a.entity_type))&&byId[String(a.entity_id)]?byId[String(a.entity_id)]:'';JAN[ja]=String((a&&a.name)||'');jaNew++}
  const num=(ja&&JA[ja])||byId[String(i.client_id||'')]||'';if(!num){nNo++;if(ja&&JAN[ja]===undefined){try{const j=await get('/journal_accounts/'+ja+'.json');const a=j&&j.data&&(j.data.JournalAccount||j.data);JAN[ja]=String((a&&a.name)||'')}catch(e){JAN[ja]=''}}const rec={id:String(i.id),d:i.date,amt:f(i.amount),by:i.category||'',no:i.expense_number||'',tr:String(i.treasury_name||i.treasury_id||''),acc:JAN[ja]||(i.client_id?'عميل غير موجود':'بدون حساب')};if(/جار.*المالك|^\s*المبيعات/.test(JAN[ja]||'')&&f(i.amount)>0){push(ym(i.date),'own',rec);nOwn++}else push(ym(i.date),'nx',rec);continue}
  push(ym(i.date),'pay',{id:String(i.id),d:i.date,num,amt:f(i.amount),by:i.category||'',no:i.expense_number||'',at:Date.parse(String(i.modified||i.created||i.date).replace(' ','T'))||Date.parse(i.date)});np++}
N.pay=np;N.payNoClient=nNo;if(jaNew)await jaRef.set({m:JA});
// المخزون
const PNAME={};
let st={};try{(await all('/stores.json','Store')).forEach(s=>{st[String(s.id)]=s.name})}catch(e){errs.push('stores:'+e.message)}
let prod=[];try{const PR=await all('/products.json','Product');PR.forEach(p=>{if(p.id&&p.name)PNAME[String(p.id)]=String(p.name).trim()});prod=PR.filter(p=>p.deactivate!=='1'&&p.type!=='2').map(p=>{const s={};(Array.isArray(p.ProductStock)?p.ProductStock:Object.values(p.ProductStock||{})).forEach(x=>{if(f(x.balance))s[String(x.store_id)]=f(x.balance)});return{n:p.name,id:String(p.id),code:p.product_code||'',bal:f(p.stock_balance),s,track:p.track_stock==='1',pr:f(p.unit_price),mn:f(p.minimum_price)}})}catch(e){errs.push('products:'+e.message)}
N.prod=prod.length;
// رصيد كل عميل في دفترة (حساب العميل في شجرة الحسابات) لضبط كشف الحساب
const BAL={},JAC={},ACC={};if(!QUICK)try{const ja=await all('/journal_accounts.json','JournalAccount');const JK={};ja.forEach(a=>{if(/^5/.test(String(a.code||'')))ACC[String(a.id)]={c:String(a.code),n:String(a.name||'').trim()};Object.keys(a).forEach(k=>{if(/open|start/i.test(k)&&f(a[k]))JK[k]=(JK[k]||0)+1});N.jaOpen=JK;const num=a.entity_id&&(!a.entity_type||/client/i.test(a.entity_type))&&byId[String(a.entity_id)];if(num)JAC[String(a.id)]=num;if(num)BAL[num]=(BAL[num]||0)+f(a.total_debit)-f(a.total_credit)})}catch(e){errs.push('balances:'+e.message)}
N.bal=Object.keys(BAL).length;
// فحص تلقائي: مجموع أصناف كل فاتورة لازم يساوي إجماليها في دفترة
const CHK={inv:0,bad:[]};Object.values(docs).forEach(x=>x.inv.forEach(v=>{CHK.inv++;const s2=R2(v.it.reduce((a,[p,q,u,n,tx])=>a+n+tx,0));if(Math.abs(s2-v.t)>0.05){CHK.bad.push((v.r?v.r+' ':'')+v.no+' ('+s2+' ≠ '+v.t+')');v.it.push(['خصم على إجمالي الفاتورة',0,0,R2(v.t-s2),0])}}));CHK.fixed=CHK.bad.length;CHK.bad=CHK.bad.slice(0,30);CHK.payNoClient=nNo;CHK.ownRcpt=nOwn;N.chk=CHK;
// قيود دفترة على حسابات العملاء (أرصدة افتتاحية، تسويات، سداد بقيد...) بتواريخها الحقيقية
const JE={},JT={},JALL={},EXP={};let jEmpty=0,jFetched=0,jaLook=0,jaHit=0;const OPJ={n:0,et:{},tr:0,hit:0,num:[]};if(!QUICK&&N.bal)try{const js=await all('/journals.json','Journal');N.jr=js.length;
  for(const j of js){if(j.draft==='1')continue;const et=String(j.entity_type||''),eid=String(j.entity_id||'');
    const known=/invoice|credit|refund|income|expense|payment|receipt|purchase|pos|stock|requisition/i.test(et);JALL[et||'manual']=(JALL[et||'manual']||0)+1;
    let TR=j.JournalTransaction;if(TR&&!Array.isArray(TR))TR=Object.values(TR);
    // القيد في القائمة أحيانًا بييجي من غير سطوره (زي الأرصدة الافتتاحية) — نجيبه لوحده
    if(!known&&(!TR||!TR.length)&&jEmpty++<500){const d=await get('/journals/'+j.id+'.json');const x=d&&d.data;let t2=x&&(x.JournalTransaction||(x.Journal&&x.Journal.JournalTransaction));if(t2&&!Array.isArray(t2))t2=Object.values(t2);if(t2&&t2.length){TR=t2;jFetched++}}
    if(/افتتاح|opening/i.test(String(j.description||'')+' '+et)){OPJ.n++;OPJ.et[et||'manual']=(OPJ.et[et||'manual']||0)+1;OPJ.tr+=(TR||[]).length;OPJ.hit+=(TR||[]).filter(t=>JAC[String(t.journal_account_id)]).length;if(OPJ.num.length<5)OPJ.num.push(String(j.number||j.id))}
    for(const t of (TR||[])){const jid0=String(t.journal_account_id||'');if(ACC[jid0]&&j.date){const em=ym(String(j.date).slice(0,10));const o=EXP[em]=EXP[em]||{};o[jid0]=R2((o[jid0]||0)+f(t.debit)-f(t.credit))}}
    for(const t of (TR||[])){const jid=String(t.journal_account_id||'');let num=JAC[jid];
      // حساب العميل ممكن ميكونش في قائمة الحسابات اللي رجعت (القائمة بتقف عند أول صفحة) — نسأل عنه لوحده ونحفظه
      if(!num&&jid&&!known){if(JA[jid]===undefined){const jj=await get('/journal_accounts/'+jid+'.json');const a=jj&&jj.data&&(jj.data.JournalAccount||jj.data);JA[jid]=a&&a.entity_id&&(!a.entity_type||/client/i.test(a.entity_type))&&byId[String(a.entity_id)]?byId[String(a.entity_id)]:'';jaNew++;jaLook++}num=JA[jid];if(num)jaHit++}
      const isOpen=/افتتاح/.test(String(j.description||''));
      if(!num&&jid&&known&&isOpen){if(JA[jid]===undefined){const jj=await get('/journal_accounts/'+jid+'.json');const a=jj&&jj.data&&(jj.data.JournalAccount||jj.data);JA[jid]=a&&a.entity_id&&(!a.entity_type||/client/i.test(a.entity_type))&&byId[String(a.entity_id)]?byId[String(a.entity_id)]:'';jaNew++}num=JA[jid]}
      if(!num)continue;const tk=(known&&!isOpen?'skip:':'')+(et||'manual')+(isOpen?':open':'');JT[tk]=(JT[tk]||0)+1;if(known&&!isOpen)continue;
      const amt=R2(f(t.debit)-f(t.credit));if(Math.abs(amt)<0.005||!j.date)continue;if(known&&isOpen){OPJ[amt>0?'pos':'neg']=(OPJ[amt>0?'pos':'neg']||0)+1}const d=String(j.date).slice(0,10);
      (JE[ym(d)]=JE[ym(d)]||{})['dfj'+t.id]={id:'dfj'+t.id,k:isOpen&&amt>0?'open':'adj',dfob:isOpen?1:0,c:num,amt,d,note:(String(j.description||t.description||'قيد').slice(0,80))+(j.number?' — قيد #'+j.number:''),src:'daftra',by:'daftra',at:1};
      sum[num]=(sum[num]||0)+amt;if(!first[num]||d<first[num])first[num]=d}}}catch(e){errs.push('journals:'+e.message)}
if(jaNew)await jaRef.set({m:JA});N.jtypes=JT;N.opj=OPJ;
try{const kn=Object.keys(C).filter(n=>/الخليل/.test(String((C[n]||{}).n||'')));N.obCheck=kn.map(n=>({n:Object.values(JE).reduce((a2,m)=>a2+Object.values(m).filter(e=>e.c===n&&e.dfob).length,0),adj:Object.values(JE).reduce((a2,m)=>a2+Object.values(m).filter(e=>e.c===n&&!e.dfob).length,0)}))}catch(e){}
// تشخيص: الرصيد الافتتاحي متخزن فين؟ (أسماء حقول وأعداد فقط)
if(!QUICK)try{const D={};const nz=s=>String(s||'').replace(/[إأآا]/g,'ا').replace(/ة/g,'ه').replace(/\s+/g,'');
  const dc=cli.find(c=>nz(c.business_name).includes('دلتاالذهبيه'));D.found=!!dc;
  if(dc){const r=await get('/clients/'+dc.id+'.json');const o=r&&r.data&&(r.data.Client||r.data);D.cliKeys=o?Object.keys(o).filter(k=>/bal|open|start|credit|due/i.test(k)).map(k=>k+(f(o[k])?'=#':'=0')):r.err;
    const jid=Object.keys(JAC).find(k=>JAC[k]===String(dc.client_number||'').padStart(6,'0'));D.ja=!!jid;
    if(jid){for(const ep of ['/journal_transactions.json?journal_account_id='+jid,'/journal_accounts/'+jid+'/transactions.json','/journal_accounts/'+jid+'.json']){const r2=await get(ep+(ep.includes('?')?'&':'?')+'limit=100');
      if(r2.err){D[ep.split('?')[0].replace(jid,'X')]='err '+r2.err;continue}const dd=r2.data;const arr=Array.isArray(dd)?dd:[];
      D[ep.split('?')[0].replace(jid,'X')]=arr.length?{n:arr.length,keys:Object.keys(arr[0]).slice(0,12),et:[...new Set(arr.map(x=>{const t=x.JournalTransaction||x;const jj=x.Journal||{};return String(jj.entity_type||t.entity_type||'')+(/افتتاح/.test(String(jj.description||t.description||''))?'*':'')}))].slice(0,12)}:(dd&&typeof dd==='object'?Object.keys(dd.JournalAccount||dd).filter(k=>/bal|open|start|total/i.test(k)).map(k=>k+(f((dd.JournalAccount||dd)[k])?'=#':'=0')):typeof dd)}}}
  for(const ep of ['/opening_balances.json','/client_opening_balances.json','/journals.json?entity_type=opening_balance']){const r=await get(ep+(ep.includes('?')?'&':'?')+'limit=5');D[ep]=r.err?'err '+r.err:(Array.isArray(r.data)?r.data.length+' '+(r.data[0]?Object.keys(r.data[0]).join(','):''):typeof r.data)}
  N.dbg=D}catch(e){N.dbg={e:String(e.message).slice(0,80)}}N.jaLook=jaLook+'/'+jaHit;N.jall=JALL;N.jempty=jEmpty+'/'+jFetched;
const STAFF={};
// سطور المبيعات بنفس شكل التطبيق
const normP=s=>String(s==null?'':s).toLowerCase().replace(/\s+/g,' ').trim();
const lines={},PMAP={};
Object.entries(docs).forEach(([m,x])=>{x.inv.forEach(v=>{const inv=(v.r?v.r+' #':'فاتورة #')+v.no;const c=v.num||normP(v.cn);const seen={};
  sum[c]=(sum[c]||0)+v.t;if(!first[c]||v.d<first[c])first[c]=v.d;
  v.it.forEach(([name,q,u,n,tx,pid],i)=>{const t=R2(n+tx);const base=[inv,normP(name),u,q,t].join('|');seen[base]=(seen[base]||0)+1;
    // اسم الصنف الموحد من دفترة (اسم السطر في الفاتورة ممكن يتكتب بأشكال مختلفة)
    const cn=(pid&&PNAME[pid])||name;if(normP(cn)!==normP(name))PMAP[normP(name)]=normP(cn);
    (lines[m]=lines[m]||[]).push({id:v.id+'_'+i,k:base+'#'+seen[base],inv,d:v.d,c,cn:v.cn||(C[c]||{}).n||'',p:normP(cn),pn:cn,q,u,n:R2(n),tx:R2(tx),r:v.r?1:0,src:'daftra',sp:v.sp&&v.sp!=='0'?v.sp:''})})});
  x.pay.forEach(p=>{sum[p.num]=(sum[p.num]||0)-p.amt;if(!first[p.num]||p.d<first[p.num])first[p.num]=p.d})});
const bal={};let nb=0;if(false)Object.entries(BAL).forEach(([num,b])=>{const diff=R2(b-(sum[num]||0));if(Math.abs(diff)<0.01)return;nb++;
  const d0=first[num]?new Date(Date.parse(first[num])-864e5).toISOString().slice(0,10):'2026-01-01';
  bal['dfbal_'+num]={id:'dfbal_'+num,k:'adj',c:num,amt:diff,d:d0,note:'رصيد سابق / قيود من دفترة',src:'daftra',by:'daftra',at:1}});
N.balAdj=nb;
// الكتابة
const LIVE=!!(((await db.doc('app/settings').get()).data()||{}).dfLive);N.live=LIVE;
const months=Object.keys(docs).sort();const ops=[];
months.forEach(m=>{const x=docs[m];if(LIVE)ops.push(['lines/df_'+m,{list:lines[m]||[]}]);
  const ev={};x.pay.forEach(p=>{ev['df'+p.id]={id:'df'+p.id,k:'pay',c:p.num,amt:p.amt,d:p.d,meth:'دفترة',note:'سند قبض'+(p.no?' '+p.no:'')+(p.by?' — '+p.by:''),src:'daftra',by:'daftra',at:p.at||0}});
  (x.own||[]).forEach(p=>{ev['dfo'+p.id]={id:'dfo'+p.id,k:'own',amt:p.amt,d:p.d,rep:p.by,acc:p.acc,note:'سند قبض على '+(p.acc||'جاري المالك')+(p.no?' '+p.no:'')+(p.tr?' — '+p.tr:''),src:'daftra',by:'daftra',at:1}});
  (x.nx||[]).forEach(p=>{ev['dfx'+p.id]={id:'dfx'+p.id,k:'nx',amt:p.amt,d:p.d,rep:p.by,acc:p.acc,note:'سند قبض مش على عميل — '+p.acc+(p.no?' • سند '+p.no:''),src:'daftra',by:'daftra',at:1}});
  ops.push(['ev/daftra_'+m,{m:ev}])});
const meta=(await db.doc('app/dftr_meta').get()).data()||{};
if(!QUICK)(meta.months||[]).filter(m=>!docs[m]).forEach(m=>{if(LIVE)ops.push(['lines/df_'+m,{list:[]}]);ops.push(['ev/daftra_'+m,{m:{}}])});
if(N.bal&&LIVE)ops.push(['ev/daftra_bal',{m:bal}]);
if(!QUICK&&N.bal&&LIVE){Object.entries(JE).forEach(([m,v])=>ops.push(['ev/daftra_j'+m,{m:v}]));(meta.jmonths||[]).filter(m=>!JE[m]).forEach(m=>ops.push(['ev/daftra_j'+m,{m:{}}]))}
// عملاء جدد ظهروا في فواتير دفترة → يتضافوا للتطبيق فورًا (بانتظار تحديد المنطقة)
{const cs=(await db.doc('app/customers').get()).data();const have=(cs&&cs.m)||{};const add={};
  Object.values(lines).flat().forEach(l=>{if(/^\d+$/.test(l.c)&&!have[l.c]&&!add['m.'+l.c]&&!/عينات/.test(l.cn))add['m.'+l.c]={n:l.cn,cx:'',reg:'',nw:1,src:'daftra',at:Date.now()}});
  N.newCust=Object.keys(add).length;if(N.newCust&&LIVE&&cs)await db.doc('app/customers').update(add)}
if(!QUICK&&Object.keys(EXP).length){ops.push(['pl/dftr_exp',{acc:ACC,m:EXP,at:Date.now()}]);N.exp=Object.keys(EXP).length}
ops.push(['app/dftr_cli',{m:C}],['app/dftr_prod',{list:prod,stores:st,pmap:PMAP}],['app/dftr_meta',{at:Date.now(),from:QUICK?(meta.from||FROM):FROM,months:QUICK?[...new Set((meta.months||[]).concat(months))].sort():months,jmonths:QUICK?(meta.jmonths||[]):Object.keys(JE).sort(),n:QUICK?Object.assign({},meta.n||{},{newCust:N.newCust}):N,err:errs,staff:STAFF,quick:QUICK}]);
for(let i=0;i<ops.length;i+=400){const B=db.batch();ops.slice(i,i+400).forEach(([p,v])=>B.set(db.doc(p),v));await B.commit()}
console.log('ok',JSON.stringify(N),'months',months.length,'errors',errs.length?errs.join(' | '):'none');
