// تنبيه المالك لما تتطبع فاتورة جديدة لعميل متأخر جدًا (أ. فيصل — المدير المالي)
// بيشتغل بعد مزامنة دفترة. مبيطبعش أي بيانات عملاء أو مبالغ في السجل (المستودع عام).
import admin from 'firebase-admin';
const SA=process.env.FIREBASE_SA,TG=process.env.TELEGRAM_TOKEN||'';
if(!SA){console.log('alert: no firebase');process.exit(0)}
admin.initializeApp({credential:admin.credential.cert(JSON.parse(SA))});const db=admin.firestore();
const R2=v=>Math.round(v*100)/100,fmt=v=>Math.round(v).toLocaleString('en-US');
const dn=d=>Math.floor(Date.parse(d+'T00:00:00Z')/864e5);
const T=new Date(Date.now()+3*3600e3).toISOString().slice(0,10),TN=dn(T);
const addD=n=>new Date((TN+n)*864e5).toISOString().slice(0,10);
const dmy=d=>d?d.split('-').reverse().join('/'):'—';
const esc=s=>String(s==null?'':s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));

// ===== تحميل البيانات (نفس مصادر التطبيق) =====
const [lSnap,eSnap,cuS,setS,regS,colS,stS,tgS,alS,ntS,mpS,wS,prS,dpS]=await Promise.all([db.collection('lines').get(),db.collection('ev').get(),db.doc('app/customers').get(),db.doc('app/settings').get(),db.doc('app/regions').get(),db.doc('app/coll').get(),db.doc('pl/alstate').get(),db.doc('pl/tg').get(),db.doc('pl/alerts').get(),db.doc('pl/notes').get(),db.doc('pl/tgmap').get(),db.doc('pl/watch').get(),db.doc('app/products').get(),db.doc('app/dftr_prod').get()]);
const NOTES=(ntS.exists&&ntS.data().m)||{},MAP=(mpS.exists&&mpS.data().m)||{};let notesCh=false,mapCh=false;
const CU=(cuS.exists&&cuS.data().m)||{},SET=(setS.exists&&setS.data())||{};
const REGS=(regS.exists&&regS.data().list)||[{id:'taif',name:'الطائف',rep:'د/ محمود جابر'},{id:'mkj',name:'مكة وجدة',rep:'د/ أحمد الشاذلي'},{id:'south',name:'المنطقة الجنوبية',rep:'د/ مصطفى موسى'},{id:'riyadh',name:'الرياض',rep:'د/ حسام'}];
const COLL=(colS.exists&&colS.data())||{};const TERMS0=COLL.termsV2?(+COLL.terms||120):120;
const LINES=[];lSnap.docs.forEach(d=>(d.data().list||[]).forEach(l=>LINES.push(l)));
const E={};eSnap.docs.forEach(d=>{const m=d.data().m||{};for(const id in m){const e=m[id];if(!E[id]||(e.at||0)>(E[id].at||0))E[id]=e}});
{const DO=new Set();Object.values(E).forEach(e=>{if(e.dfob&&!e.del)DO.add(e.c)});const obOff=SET.obOff!==false;Object.keys(E).forEach(id=>{const e=E[id];if(e.src==='ob'&&(obOff||DO.has(e.c)))delete E[id]})}

// ===== كشف الحساب (نفس منطق التطبيق: FIFO) =====
const ev=Object.values(E).filter(e=>!e.del);
const ovr={};ev.filter(e=>e.k==='ovr').forEach(e=>{if(!ovr[e.inv]||e.at>ovr[e.inv].at)ovr[e.inv]=e});
const LSof=c=>(CU[c]||{}).ls||SET.ledgerStart||'';
const items={},add=(c,x)=>{(items[c]=items[c]||[]).push(x)};
const INV={};LINES.forEach(l=>{if(/عينات/.test(l.cn||''))return;const o=INV[l.inv]=INV[l.inv]||{k:'inv',inv:l.inv,c:l.c,cn:l.cn,d:l.d,amt:0,net:0,ret:l.r};o.amt+=(+l.n||0)+(+l.tx||0);o.net+=(+l.n||0)});
Object.values(INV).forEach(o=>{const LS=LSof(o.c);if(LS&&o.d<LS)return;const v=ovr[o.inv];if(v){if(v.amt!=null&&v.amt!=='')o.amt=+v.amt;if(v.d)o.d=v.d}o.amt=R2(o.amt);if(Math.abs(o.amt)>0.004)add(o.c,o)});
ev.forEach(e=>{if(e.src==='daftra'&&!e.dfob&&LSof(e.c)&&e.d<LSof(e.c))return;if(e.k==='pay'||e.k==='disc'||e.k==='open'||e.k==='adj')add(e.c,e)});
function led(c){const terms=+((CU[c]||{}).terms)||TERMS0;
  const L=(items[c]||[]).map(x=>{const dr=x.k==='inv'?(x.amt>0?x.amt:0):x.k==='open'?+x.amt:x.k==='adj'?(+x.amt>0?+x.amt:0):0;
    const cr=x.k==='inv'?(x.amt<0?-x.amt:0):(x.k==='pay'||x.k==='disc')?+x.amt:x.k==='adj'?(+x.amt<0?-x.amt:0):0;return{x,d:x.d,dr,cr}}).sort((a,b)=>a.d.localeCompare(b.d)||(b.dr-a.dr));
  const q=[];let pool=0,bal=0;
  L.forEach(r=>{bal+=r.dr-r.cr;r.bal=bal;if(r.dr){let a=r.dr;if(pool>0){const u=Math.min(pool,a);pool-=u;a-=u}if(a>0.004)q.push({r,d:r.d,rem:a})}
    if(r.cr){let a=r.cr;while(a>0.004&&q.length){const o=q[0];const u=Math.min(o.rem,a);o.rem-=u;a-=u;if(o.rem<=0.004)q.shift()}if(a>0.004)pool+=a}});
  let od=0,oldest='';q.forEach(o=>{o.age=TN-dn(o.d);if(o.age>terms){od+=o.rem;if(!oldest||o.d<oldest)oldest=o.d}});
  const pays=L.filter(r=>r.x.k==='pay');const inW=(a,b)=>L.filter(r=>r.x.k==='inv'&&r.dr&&r.d>=a&&r.d<b).reduce((s,r)=>s+r.dr,0);
  const pW=(a,b)=>pays.filter(r=>r.d>=a&&r.d<b).reduce((s,r)=>s+r.cr,0);
  return{c,terms,L,open:q,bal:R2(bal),od:R2(od),oldest,lastPay:(pays[pays.length-1]||{}).d||'',
    payN:pW(addD(-90),addD(1)),dueN:inW(addD(-90-terms),addD(-terms)),payP:pW(addD(-270),addD(-90)),dueP:inW(addD(-270-terms),addD(-90-terms)),
    sN:inW(addD(-90),addD(1)),sP:inW(addD(-180),addD(-90))}}
// الفئات اللي اتفقنا عليها مع مصطفى
function cat(x,skip=0){if(x.od<1000)return null;
  if(x.payN<=0)return{k:'A',t:'🔴 مبيدفعش خالص من 3 شهور'};
  const cN=x.dueN>0?x.payN/x.dueN:1,cP=x.dueP>0?x.payP/x.dueP:1;
  if(cP>=0.9&&cN<0.7)return{k:'D',t:'🟠 كان كويس واتغيّر'};
  if(cN<0.9){if(x.sN-skip>1.3*Math.max(x.sP,1))return null;return{k:'B',t:'🟠 متعود يدفع أقل من المستحق'}}
  return null}
const regOf=c=>{const r=REGS.find(y=>y.id===(CU[c]||{}).reg);return r?r:{name:'بدون منطقة',rep:''}};
const nameOf=c=>(CU[c]||{}).n||(INV[Object.keys(INV).find(k=>INV[k].c===c)]||{}).cn||c;

// ===== الفواتير الجديدة =====
const st=stS.exists?stS.data():null;const seen=new Set((st&&st.seen)||[]);
const cur=Object.values(INV).filter(o=>!o.ret&&o.amt>0&&o.d>=addD(-60));
const fresh=st?cur.filter(o=>!seen.has(o.inv)&&o.d>=addD(-3)):[];
const alerts=[];
for(const o of fresh){const x=led(o.c);const k=cat(x,o.amt);if(!k)continue;alerts.push({o,x,k})}

// ===== تيليجرام =====
async function tg(method,body,isForm){let r;try{r=await fetch('https://api.telegram.org/bot'+TG+'/'+method,isForm?{method:'POST',body}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})}catch(e){return{ok:false}}try{return await r.json()}catch(e){return{ok:false}}}
let chat=tgS.exists?tgS.data().chat:null,newChat=false,OFF=tgS.exists?(tgS.data().off||0):0;
if(TG&&!chat){const u=await tg('getUpdates',{});const m=(u.result||[]).map(x=>x.message||x.my_chat_member).filter(x=>x&&x.chat&&x.chat.type==='private').pop();if(m){chat=m.chat.id;newChat=true;await db.doc('pl/tg').set({chat,at:Date.now()})}}
function stmtHtml(x,o,k){const R=regOf(x.c);const open=x.open.slice().sort((a,b)=>a.d.localeCompare(b.d));
  const pays=x.L.filter(r=>r.x.k==='pay'&&r.d>=addD(-182)).reverse();const mv=x.L.slice(-40).reverse();
  const row=(cells,st='')=>'<tr'+st+'>'+cells.map(v=>'<td>'+v+'</td>').join('')+'</tr>';
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>كشف حساب ${esc(nameOf(x.c))}</title><style>
body{font-family:-apple-system,Tahoma,sans-serif;margin:0;padding:12px;background:#f1f5f9;color:#0f172a;font-size:15px}
.h{background:#b91c1c;color:#fff;border-radius:14px;padding:14px}.h b{font-size:19px;display:block}
.k{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}.k div{flex:1 1 45%;border-radius:12px;padding:10px;color:#fff}.k span{font-size:12px;display:block}.k b{font-size:19px}
h3{margin:16px 0 6px;padding:6px 10px;border-radius:8px;color:#fff}table{width:100%;border-collapse:collapse;background:#fff;font-size:14px}td,th{border:1px solid #cbd5e1;padding:6px}th{background:#1e3a8a;color:#fff}
.late td{background:#fee2e2;color:#991b1b;font-weight:bold}</style></head><body>
<div class="h"><b>🚨 ${esc(nameOf(x.c))}</b>${esc(R.name)}${R.rep?' — '+esc(R.rep):''}<br>${esc(k.t)}</div>
<div class="k"><div style="background:#dc2626"><span>متأخر أكتر من ${x.terms} يوم</span><b>${fmt(x.od)}</b></div><div style="background:#1e3a8a"><span>الرصيد كله</span><b>${fmt(x.bal)}</b></div>
<div style="background:#ea580c"><span>أقدم فاتورة متأخرة</span><b>${dmy(x.oldest)}</b></div><div style="background:#475569"><span>آخر سداد</span><b>${dmy(x.lastPay)}</b></div>
<div style="background:#7c3aed;flex-basis:100%"><span>الفاتورة الجديدة</span><b>${esc(o.inv)} — ${fmt(o.amt)} ريال — ${dmy(o.d)}</b></div></div>
<h3 style="background:#dc2626">الفواتير المفتوحة (${open.length})</h3><table><tr><th>التاريخ</th><th>الفاتورة</th><th>الباقي</th><th>العمر</th></tr>${open.map(q=>row([dmy(q.d),esc(q.r.x.inv||'رصيد سابق'),fmt(q.rem),q.age+' يوم'],q.age>x.terms?' class="late"':'')).join('')}</table>
<h3 style="background:#059669">السداد آخر 6 شهور (${fmt(pays.reduce((s,r)=>s+r.cr,0))})</h3><table><tr><th>التاريخ</th><th>المبلغ</th></tr>${pays.map(r=>row([dmy(r.d),fmt(r.cr)])).join('')||'<tr><td colspan=2>مفيش ولا سداد</td></tr>'}</table>
<h3 style="background:#1e3a8a">آخر الحركات</h3><table><tr><th>التاريخ</th><th>البيان</th><th>مدين</th><th>دائن</th><th>الرصيد</th></tr>${mv.map(r=>row([dmy(r.d),esc(r.x.inv||({pay:'سداد',disc:'خصم',open:'رصيد افتتاحي',adj:'تسوية'})[r.x.k]||''),r.dr?fmt(r.dr):'',r.cr?fmt(r.cr):'',fmt(r.bal)])).join('')}</table>
<p style="font-size:12px;color:#64748b">من أ. فيصل الحربي — ألفا كيو • ${dmy(T)}</p></body></html>`}
function msg(x,o,k,test){const R=regOf(x.c);return (test?'🧪 <b>تنبيه تجريبي</b>\n\n':'')+'🚨 <b>فاتورة جديدة لعميل متأخر</b>\n\n'+
  '🏥 <b>'+esc(nameOf(x.c))+'</b>\n📍 '+esc(R.name)+(R.rep?' — '+esc(R.rep):'')+'\n'+esc(k.t)+'\n\n'+
  '🧾 الفاتورة الجديدة: <b>'+esc(o.inv)+'</b> بـ <b>'+fmt(o.amt)+'</b> ريال ('+dmy(o.d)+')\n'+
  '⏰ متأخر +'+x.terms+' يوم: <b>'+fmt(x.od)+'</b> ريال\n📅 أقدم فاتورة متأخرة: '+dmy(x.oldest)+'\n💵 آخر سداد: '+dmy(x.lastPay)+'\n💰 الرصيد كله: '+fmt(x.bal)+noteTxt(x.c)+'\n\nكشف الحساب مرفق 👇\n↩️ رد على الرسالة دي لو عايز تسجّل ملاحظة (مثلًا: وعد يسدد 5000 يوم 30/12)'}
function noteTxt(c){const L=(NOTES[c]||[]).slice(-3);if(!L.length)return '';return '\n\n📝 <b>ملاحظاتك:</b>\n'+L.map(n=>'• '+dmy(new Date(n.at+3*3600e3).toISOString().slice(0,10))+': '+esc(n.t)+(n.due?' (⏰ '+dmy(n.due)+')':'')).join('\n')}
async function send(x,o,k,test){if(!TG||!chat)return false;const a=await tg('sendMessage',{chat_id:chat,text:msg(x,o,k,test),parse_mode:'HTML'});if(a.ok){MAP[a.result.message_id]={c:x.c,at:Date.now()};mapCh=true}
  const fd=new FormData();fd.append('chat_id',String(chat));fd.append('document',new Blob([stmtHtml(x,o,k)],{type:'text/html'}),'كشف حساب '+String(nameOf(x.c)).replace(/[\\/:*?"<>|]/g,' ').slice(0,60)+'.html');
  const b=await tg('sendDocument',fd,true);if(b&&b.ok){MAP[b.result.message_id]={c:x.c,at:Date.now()};mapCh=true}return !!a.ok}
const rec=(x,o,k,sent,test)=>({id:o.inv+'_'+o.c,at:Date.now(),c:o.c,n:nameOf(o.c),reg:(CU[o.c]||{}).reg||'',inv:o.inv,d:o.d,amt:R2(o.amt),cat:k.k,ct:k.t,od:x.od,oldest:x.oldest,lastPay:x.lastPay,bal:x.bal,sent:!!sent,test:!!test});
const prev=(alS.exists&&alS.data().list)||[];const out=[];
if(!st||newChat||process.env.ALERT_TEST){// أول تشغيل أو أول ما تيليجرام يتربط: رسالة ترحيب + تنبيه تجريبي بنفس الشكل
  if(TG&&chat&&!process.env.ALERT_TEST){await tg('sendMessage',{chat_id:chat,text:'✅ <b>أ. فيصل الحربي متصل</b>\nمن دلوقتي هبلّغك هنا أول ما تتطبع فاتورة لعميل متأخر جدًا، ومعاها كشف حسابه.',parse_mode:'HTML'})}
  const cand=cur.map(o=>({o,x:led(o.c)})).map(v=>Object.assign(v,{k:cat(v.x,v.o.amt)})).filter(v=>v.k).sort((a,b)=>b.o.d.localeCompare(a.o.d))[0];
  if(cand){const ok=await send(cand.x,cand.o,cand.k,true);out.push(rec(cand.x,cand.o,cand.k,ok,true))}
}
if(st)for(const a of alerts){const ok=await send(a.x,a.o,a.k,false);out.push(rec(a.x,a.o,a.k,ok,false))}

// ===== ملاحظات مصطفى من تيليجرام (رد على رسالة التنبيه) + التذكير =====
const AD={'٠':0,'١':1,'٢':2,'٣':3,'٤':4,'٥':5,'٦':6,'٧':7,'٨':8,'٩':9};const toEn=t=>String(t).replace(/[٠-٩]/g,d=>AD[d]);
function parseDue(t){t=toEn(t);let m=t.match(/(\d{1,2})\s*[\/\-.]\s*(\d{1,2})(?:\s*[\/\-.]\s*(\d{2,4}))?/);const Y=+T.slice(0,4),M=+T.slice(5,7),D=+T.slice(8,10);
  const mk=(y,mo,d)=>{const s=new Date(Date.UTC(y,mo-1,d)).toISOString().slice(0,10);return s};
  if(m){let d=+m[1],mo=+m[2],y=m[3]?(+m[3]<100?2000+ +m[3]:+m[3]):Y;if(mo>=1&&mo<=12&&d>=1&&d<=31){let r=mk(y,mo,d);if(!m[3]&&r<T)r=mk(y+1,mo,d);return{due:r,rest:t.replace(m[0],' ')}}}
  if(/بكر[هة]/.test(t))return{due:addD(1),rest:t};if(/النهارد[هة]|اليوم/.test(t))return{due:T,rest:t};
  m=t.match(/يوم\s*(\d{1,2})(?!\d)/);if(m){const d=+m[1];if(d>=1&&d<=31){let r=mk(Y,M,d);if(d<D)r=mk(M===12?Y+1:Y,M===12?1:M+1,d);return{due:r,rest:t.replace(m[0],' ')}}}
  return{due:'',rest:t}}
const amtOf=t=>{const m=toEn(t).replace(/,/g,'').match(/(\d{3,7})(?!\s*[\/\-.]\s*\d)/);return m?+m[1]:0};
if(TG&&chat){const u=await tg('getUpdates',{offset:OFF+1,timeout:0});
  for(const up of (u.result||[])){OFF=Math.max(OFF,up.update_id);const m=up.message;if(!m||!m.chat||String(m.chat.id)!==String(chat)||!m.text)continue;
    const txt=m.text.trim();if(/^\/start/.test(txt))continue;
    const rp=m.reply_to_message&&MAP[m.reply_to_message.message_id];
    if(!rp){await tg('sendMessage',{chat_id:chat,text:'↩️ علشان أعرف العميل، اعمل «رد» على رسالة التنبيه بتاعته واكتب ملاحظتك.',reply_to_message_id:m.message_id});continue}
    const {due,rest}=parseDue(txt);const amt=amtOf(rest);
    (NOTES[rp.c]=NOTES[rp.c]||[]).push({t:txt.slice(0,300),at:Date.now(),d:T,due,amt,rem:0});NOTES[rp.c]=NOTES[rp.c].slice(-20);notesCh=true;
    await tg('sendMessage',{chat_id:chat,text:'✅ اتسجّلت على <b>'+esc(nameOf(rp.c))+'</b>'+(due?'\n⏰ هفكّرك يوم '+dmy(due)+(amt?' بوعد سداد '+fmt(amt)+' ريال':''):''),parse_mode:'HTML',reply_to_message_id:m.message_id})}
  const H=+new Date(Date.now()+3*3600e3).toISOString().slice(11,13);
  if(H>=9)for(const c in NOTES)for(const n of NOTES[c]){if(!n.due||n.rem||n.due>T)continue;
    const x=led(c);const paid=x.L.filter(r=>r.x.k==='pay'&&r.d>=n.d).reduce((s,r)=>s+r.cr,0);
    const st2=paid>0.5?'💵 نزل سداد <b>'+fmt(paid)+'</b> ريال في دفترة من يوم الملاحظة'+(n.amt?(paid+0.5>=n.amt?' ✅ (الوعد اتنفّذ)':' — أقل من الوعد ('+fmt(n.amt)+')'):''):'❌ لسه مفيش ولا سداد نزل في دفترة من يوم الملاحظة';
    const a=await tg('sendMessage',{chat_id:chat,text:'⏰ <b>تذكير</b> — '+esc(nameOf(c))+'\n📝 '+esc(n.t)+'\n\n'+st2+'\n⏰ متأخر +120: '+fmt(x.od)+' • الرصيد: '+fmt(x.bal),parse_mode:'HTML'});
    if(a.ok){n.rem=Date.now();notesCh=true;MAP[a.result.message_id]={c,at:Date.now()};mapCh=true}}}

// ===== عين أ. فيصل: أخطاء فورية + أخبار حلوة + تقرير يومي وأسبوعي =====
const W=wS.exists?wS.data():{};const first=!wS.exists;const ERR=[],GOOD=[];
const nP=t=>String(t==null?'':t).toLowerCase().replace(/\s+/g,' ').trim();
const PRODS=((prS.exists&&prS.data().list)||[]);const PCOST={};PRODS.forEach(p=>{const cs=(p.costs&&p.costs.length)?p.costs:(p.cost!=null&&p.cost!==''?[{f:'2000-01-01',c:+p.cost}]:[]);if(cs.length&&p.n)PCOST[nP(p.n)]=cs});
const costAt=(p,d)=>{const cs=PCOST[p];if(!cs)return null;let c=null;cs.slice().sort((a,b)=>a.f.localeCompare(b.f)).forEach(x=>{if(x.f<=d)c=+x.c});return c==null?+cs[0].c:c};
const LPR={};((dpS.exists&&dpS.data().list)||[]).forEach(x=>{if(+x.pr>0)LPR[nP(x.n)]=+x.pr});
const regName=id=>{const r=REGS.find(y=>y.id===id);return r?r.name:'بدون منطقة'};
const repReg=t=>/محمود/.test(t||'')?'taif':/شاذل/.test(t||'')?'mkj':/مصطف/.test(t||'')?'south':/حسام/.test(t||'')?'riyadh':'';
const RG=['taif','mkj','south','riyadh'];
const linesOf={};LINES.forEach(l=>{(linesOf[l.inv]=linesOf[l.inv]||[]).push(l)});
const recent=Object.values(INV).filter(o=>!o.ret&&o.amt>0&&o.d>=addD(-45));
const prevInv=W.inv||{};const nowInv={};recent.forEach(o=>{nowInv[o.inv]={c:o.c,a:R2(o.amt),d:o.d}});
if(!first){
  // فواتير اتمسحت أو اتعدّلت
  const gone=Object.keys(prevInv).filter(k=>!nowInv[k]&&prevInv[k].d>=addD(-40));
  if(gone.length<=5&&Object.keys(nowInv).length>=0.8*Object.keys(prevInv).length)gone.forEach(k=>ERR.push('🗑️ <b>فاتورة اختفت من دفترة</b>: '+esc(k)+' — '+esc(nameOf(prevInv[k].c))+' بـ '+fmt(prevInv[k].a)+' ('+dmy(prevInv[k].d)+')'));
  Object.keys(nowInv).forEach(k=>{const a=prevInv[k];if(a&&Math.abs(a.a-nowInv[k].a)>1)ERR.push('✏️ <b>فاتورة اتعدّلت</b>: '+esc(k)+' — '+esc(nameOf(nowInv[k].c))+': كانت '+fmt(a.a)+' وبقت '+fmt(nowInv[k].a))});
  const freshW=recent.filter(o=>!prevInv[o.inv]);
  // مقارنة الأسعار
  const maxU={};LINES.forEach(l=>{if(l.d>=addD(-365)&&+l.u>(maxU[l.p]||0)&&!l.r)maxU[l.p]=+l.u});
  const DUPS=new Set();for(const o of freshW){const L=(linesOf[o.inv]||[]).filter(l=>!l.r);
    // مكررة
    const dup=recent.find(z=>z.inv!==o.inv&&z.c===o.c&&z.d===o.d&&Math.abs(z.amt-o.amt)<0.5);if(dup&&!DUPS.has(dup.inv)){DUPS.add(o.inv);ERR.push('👯 <b>فاتورة شكلها مكررة</b>: '+esc(o.inv)+' و'+esc(dup.inv)+' — '+esc(nameOf(o.c))+' بنفس المبلغ '+fmt(o.amt)+' في نفس اليوم')}
    // أقل من التكلفة
    const low=L.filter(l=>+l.q>0&&+l.n>0&&costAt(l.p,l.d)!=null&&(+l.n/+l.q)<costAt(l.p,l.d)-0.01);
    if(low.length)ERR.push('📉 <b>سعر أقل من التكلفة</b>: '+esc(o.inv)+' — '+esc(nameOf(o.c))+': '+low.map(l=>esc(l.pn||l.p)+' بـ '+R2(l.n/l.q)+' والتكلفة '+costAt(l.p,l.d)).join('، '));
    // خصم مختلف عن المتفق
    const ag=(CU[o.c]||{}).ag;if(ag){const G={};L.forEach(l=>{if(/خصم على إجمالي/.test(l.pn||''))return;const it=G[l.p]=G[l.p]||{p:l.p,pn:l.pn,q:0,n:0,fr:0};if(Math.abs(+l.n)<0.005&&+l.q>0){it.fr+=+l.q;return}if(+l.n>0&&+l.q>0){it.q+=+l.q;it.n+=+l.n}});
      const bad=[];Object.values(G).forEach(it=>{if(!(it.q>0))return;const a=ag[it.p]||ag['*'];if(!a||(a.at&&o.d<a.at))return;const ref=LPR[it.p]||maxU[it.p];if(!(ref>0))return;
        const d0=R2((1-it.n/(it.q*ref))*100);const expF=+a.bf>0&&+a.bq>0?Math.floor(it.q/a.bq)*a.bf:0,expMax=+a.bf>0&&+a.bq>0?Math.ceil(it.q*a.bf/a.bq):0;
        if(Math.abs(d0-(+a.d||0))>0.5||it.fr<expF-0.01||it.fr>expMax+0.01)bad.push(esc(it.pn||it.p)+': خصم '+d0+'% وبونص '+it.fr+' (المتفق '+(+a.d||0)+'%'+(+a.bq>0?' و'+a.bq+'+'+a.bf:'')+')')});
      if(bad.length)ERR.push('🏷️ <b>خصم/بونص مختلف عن المتفق</b>: '+esc(o.inv)+' — '+esc(nameOf(o.c))+'\n   '+bad.join('\n   '))}
    // عميل رجع يشتري / عميل جديد
    const before=Object.values(INV).filter(z=>z.c===o.c&&!z.ret&&z.inv!==o.inv&&z.d<=o.d).sort((a,b)=>b.d.localeCompare(a.d))[0];
    if(!before)GOOD.push('🆕 <b>عميل جديد</b>: '+esc(nameOf(o.c))+' ('+esc(regName((CU[o.c]||{}).reg))+') — أول فاتورة بـ '+fmt(o.amt));
    else{const gap=dn(o.d)-dn(before.d);if(gap>=90)GOOD.push('🔄 <b>عميل رجع يشتري</b> بعد '+gap+' يوم: '+esc(nameOf(o.c))+' — فاتورة بـ '+fmt(o.amt))}}
  // سندات جديدة
  const prevRc=new Set(W.rc||[]);
  const newRc=ev.filter(e=>e.src==='daftra'&&(e.k==='pay'||e.k==='own'||e.k==='nx')&&e.d>=addD(-7)&&!prevRc.has(e.id||''));
  for(const e of newRc){
    if(e.k==='own'||e.k==='nx')ERR.push('🏦 <b>سند قبض مش على حساب عميل</b>: '+fmt(e.amt)+' ريال على «'+esc(e.acc||'جاري المالك')+'»'+(e.rep?' — '+esc(e.rep):'')+' ('+dmy(e.d)+') — اتأكد إنه يتسجل على العميل');
    else if(e.c){const x=led(e.c);const prevPays=x.L.filter(r=>r.x.k==='pay'&&r.d<e.d);const lastP=prevPays.length?prevPays[prevPays.length-1].d:'';
      const avg=prevPays.filter(r=>r.d>=addD(-180)).reduce((a,r)=>a+r.cr,0)/6;
      if((!lastP||dn(e.d)-dn(lastP)>=90)&&+e.amt>=500)GOOD.push('💚 <b>عميل كان متوقف دفع</b>: '+esc(nameOf(e.c))+' سدد '+fmt(e.amt)+(lastP?' (آخر سداد كان '+dmy(lastP)+')':''));
      else if(avg>0&&+e.amt>=2*avg&&+e.amt>=2000)GOOD.push('💚 <b>سداد كبير</b>: '+esc(nameOf(e.c))+' سدد '+fmt(e.amt)+' (ضعف متوسطه الشهري أو أكتر)')}}
  // تعديل بأثر رجعي (مقارنة برصيد ثابت التاريخ)
  if(W.snap&&W.snap.d){const sd=W.snap.d;const b=W.snap.b||{};const all=new Set([...Object.keys(b),...Object.keys(items)]);
    for(const c of all){const x=led(c);const v=R2(x.L.filter(r=>r.d<=sd).reduce((a,r)=>a+r.dr-r.cr,0));const old=b[c]||0;
      const P=(W.pend=W.pend||{});
      if(Math.abs(v-old)<=1){delete P[c];continue}
      // لازم الفرق يثبت في مزامنتين بينهم ساعة على الأقل قبل ما يطلع تنبيه (علشان التذبذب المؤقت أثناء المزامنة)
      if(!P[c]||Math.abs(P[c].v-v)>1){P[c]={v,t:Date.now()};continue}
      if(Date.now()-P[c].t<55*60e3)continue;
      ERR.push('⚠️ <b>تعديل بتاريخ قديم في دفترة</b>: '+esc(nameOf(c))+' — رصيده يوم '+dmy(sd)+' كان '+fmt(old)+' وبقى '+fmt(v)+' (فرق '+fmt(v-old)+')');b[c]=v;delete P[c]}}
}
// تحديث اللقطة الثابتة كل 7 أيام
if(!W.snap||!W.snap.at||Date.now()-W.snap.at>7*864e5){const sd=addD(-30),b={};Object.keys(items).forEach(c=>{const x=led(c);const v=R2(x.L.filter(r=>r.d<=sd).reduce((a,r)=>a+r.dr-r.cr,0));if(Math.abs(v)>0.5)b[c]=v});W.snap={d:sd,b,at:Date.now()}}
W.inv=nowInv;W.rc=ev.filter(e=>e.src==='daftra'&&(e.k==='pay'||e.k==='own'||e.k==='nx')&&e.d>=addD(-14)).map(e=>e.id||'').filter(Boolean);
async function sendLong(txt){if(!TG||!chat)return;const parts=[];let cur2='';for(const ln of txt.split('\n')){if((cur2+ln).length>3800){parts.push(cur2);cur2=''}cur2+=ln+'\n'}if(cur2.trim())parts.push(cur2);for(const p2 of parts)await tg('sendMessage',{chat_id:chat,text:p2,parse_mode:'HTML'})}
if(ERR.length||GOOD.length){let t='💼 <b>أ. فيصل</b>\n';if(ERR.length)t+='\n🚨 <b>محتاج انتباهك</b>\n'+ERR.map(x=>'• '+x).join('\n')+'\n';if(GOOD.length)t+='\n🟢 <b>أخبار حلوة</b>\n'+GOOD.map(x=>'• '+x).join('\n');await sendLong(t)}
// ---- التقارير ----
const HR=+new Date(Date.now()+3*3600e3).toISOString().slice(11,13);
const salesBy=(a,b)=>{const o={};RG.forEach(r=>o[r]=0);o.x=0;Object.values(INV).forEach(z=>{if(z.d>=a&&z.d<b){const r=(CU[z.c]||{}).reg;if(r in o)o[r]+=z.net;else o.x+=z.net}});return o};
const collBy=(a,b)=>{const o={};RG.forEach(r=>o[r]=0);o.x=0;ev.forEach(e=>{if(e.src!=='daftra'||!(e.d>=a&&e.d<b))return;if(e.k==='pay'){const r=(CU[e.c]||{}).reg;if(r in o)o[r]+=+e.amt;else o.x+=+e.amt}else if(e.k==='own'){const r=repReg(e.rep);if(r)o[r]+=+e.amt;else o.x+=+e.amt}});return o};
const sumO=o=>Object.values(o).reduce((a,b)=>a+b,0);
const arrow=(a,b)=>b<=0?'':a>=b*1.1?' 🟢↑'+Math.round((a/b-1)*100)+'%':a<=b*0.9?' 🔴↓'+Math.round((1-a/b)*100)+'%':' ↔️';
const RT=!!process.env.REPORT_TEST;
if(((HR>=22&&W.daily!==T)||RT)&&TG&&chat){const s1=salesBy(T,addD(1)),c1=collBy(T,addD(1));
  let t='🌙 <b>تقرير النهارده — '+dmy(T)+'</b>\n\n🧾 <b>البيع</b> (بدون ضريبة): <b>'+fmt(sumO(s1))+'</b>\n'+RG.map(r=>'• '+regName(r)+': '+fmt(s1[r])).join('\n')+(s1.x>0.5?'\n• أخرى: '+fmt(s1.x):'')+
  '\n\n💵 <b>التحصيل</b>: <b>'+fmt(sumO(c1))+'</b>\n'+RG.map(r=>'• '+regName(r)+': '+fmt(c1[r])).join('\n')+(c1.x>0.5?'\n• غير محدد: '+fmt(c1.x):'');
  await sendLong((RT?'🧪 <b>تجربة</b>\n':'')+t);if(!RT)W.daily=T}
const dow=new Date((TN)*864e5).getUTCDay();// 6 = السبت
if(((dow===6&&HR>=9&&W.weekly!==T)||RT)&&TG&&chat){const a=addD(-7),b=addD(0),pa=addD(-14);const sN2=salesBy(a,b),sP2=salesBy(pa,a),cN2=collBy(a,b),cP2=collBy(pa,a);
  let t='📊 <b>التقرير الأسبوعي</b> ('+dmy(a)+' – '+dmy(addD(-1))+')\n\n🧾 <b>البيع</b>: '+fmt(sumO(sN2))+arrow(sumO(sN2),sumO(sP2))+'\n'+RG.map(r=>'• '+regName(r)+': '+fmt(sN2[r])+arrow(sN2[r],sP2[r])).join('\n')+
  '\n\n💵 <b>التحصيل</b>: '+fmt(sumO(cN2))+arrow(sumO(cN2),sumO(cP2))+'\n'+RG.map(r=>'• '+regName(r)+': '+fmt(cN2[r])+arrow(cN2[r],cP2[r])).join('\n');
  // الجنوب قصاد الخطة
  const TGT={'01':33000,'02':37000,'03':42000,'04':46000};const mo=T.slice(5,7);const m0=T.slice(0,8)+'01';const sm=salesBy(m0,addD(1)).south;
  const dim=new Date(Date.UTC(+T.slice(0,4),+mo,0)).getUTCDate();const day=+T.slice(8,10);
  if(TGT[mo])t+='\n\n🎯 <b>خطة الجنوب</b>: الشهر لحد دلوقتي '+fmt(sm)+' من هدف '+fmt(TGT[mo])+' (المفروض حوالي '+fmt(TGT[mo]*day/dim)+' لحد النهارده)'+(sm>=TGT[mo]*day/dim?' ✅':' ⚠️');
  const naso=LINES.filter(l=>l.d>=m0&&/nasocare/i.test(l.p||'')&&(CU[l.c]||{}).reg==='south'&&!l.r).reduce((s2,l)=>s2+(+l.q||0),0);
  t+='\n💊 Nasocare في الجنوب الشهر ده: <b>'+fmt(naso)+'</b> علبة (الهدف حوالي 260)';
  // عدّوا 120 الأسبوع ده + أصناف زادت
  const crossed=[];Object.keys(items).forEach(c=>{const x=led(c);const o=x.open.find(q=>q.age>x.terms&&q.age<=x.terms+7);if(o)crossed.push([nameOf(c),o.rem])});
  if(crossed.length)t+='\n\n⏰ <b>عدّوا الـ 120 يوم الأسبوع ده</b>:\n'+crossed.sort((p,q)=>q[1]-p[1]).slice(0,8).map(z=>'• '+esc(z[0])+': '+fmt(z[1])).join('\n');
  const pq=(x0,x1)=>{const o={};LINES.forEach(l=>{if(l.r||!(l.d>=x0&&l.d<x1))return;const r=(CU[l.c]||{}).reg;if(!r)return;const k=r+'|'+(l.pn||l.p);o[k]=(o[k]||0)+(+l.q||0)});return o};
  const q1=pq(addD(-28),b),q0=pq(addD(-56),addD(-28));const up=Object.keys(q1).map(k=>[k,q1[k],q0[k]||0]).filter(z=>z[1]>=20&&z[1]>=1.3*z[2]).sort((p,q)=>(q[1]-q[2])-(p[1]-p[2])).slice(0,5);
  if(up.length)t+='\n\n🟢 <b>أصناف زادت</b> (آخر 4 أسابيع):\n'+up.map(z=>{const [r,n]=z[0].split('|');return '• '+esc(n)+' — '+regName(r)+': '+fmt(z[1])+' علبة'+(z[2]?' (كانت '+fmt(z[2])+')':' (جديد)')}).join('\n');
  const better=[];Object.keys(items).forEach(c=>{const x=led(c);if(x.od<1000&&x.bal<1000)return;const cN=x.dueN>0?x.payN/x.dueN:null,cP=x.dueP>0?x.payP/x.dueP:null;if(cN!=null&&cP!=null&&cP<0.7&&cN>=0.9)better.push(nameOf(c))});
  if(better.length)t+='\n\n💚 <b>عملاء الدفع عندهم اتحسّن</b>:\n'+better.slice(0,8).map(n=>'• '+esc(n)).join('\n');
  await sendLong((RT?'🧪 <b>تجربة</b>\n':'')+t);if(!RT)W.weekly=T}
cur.forEach(o=>seen.add(o.inv));
const keep=[...seen].filter(id=>cur.some(o=>o.inv===id));
const ops=[db.doc('pl/alstate').set({seen:keep,at:Date.now()}),db.doc('pl/watch').set(W)];
if(TG&&chat)ops.push(db.doc('pl/tg').set({chat,off:OFF,at:Date.now()},{merge:true}));
if(notesCh)ops.push(db.doc('pl/notes').set({m:NOTES,at:Date.now()}));
if(mapCh){const lim=Date.now()-120*864e5;Object.keys(MAP).forEach(k=>{if(MAP[k].at<lim)delete MAP[k]});ops.push(db.doc('pl/tgmap').set({m:MAP}))}
if(out.length)ops.push(db.doc('pl/alerts').set({list:out.concat(prev.filter(p=>!out.some(q=>q.id===p.id))).slice(0,200),at:Date.now()}));
await Promise.all(ops);
console.log('alert ok','watch',first?'init':ERR.length+'/'+GOOD.length,'notes',notesCh?1:0,'first',!st,'new',fresh.length,'alerts',out.length,'tg',TG?(chat?'ready':'no-chat'):'no-token');
