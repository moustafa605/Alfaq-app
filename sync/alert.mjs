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
const [lSnap,eSnap,cuS,setS,regS,colS,stS,tgS,alS,ntS,mpS]=await Promise.all([db.collection('lines').get(),db.collection('ev').get(),db.doc('app/customers').get(),db.doc('app/settings').get(),db.doc('app/regions').get(),db.doc('app/coll').get(),db.doc('pl/alstate').get(),db.doc('pl/tg').get(),db.doc('pl/alerts').get(),db.doc('pl/notes').get(),db.doc('pl/tgmap').get()]);
const NOTES=(ntS.exists&&ntS.data().m)||{},MAP=(mpS.exists&&mpS.data().m)||{};let notesCh=false,mapCh=false;
const CU=(cuS.exists&&cuS.data().m)||{},SET=(setS.exists&&setS.data())||{};
const REGS=(regS.exists&&regS.data().list)||[{id:'taif',name:'الطائف',rep:'د/ محمود جابر'},{id:'mkj',name:'مكة وجدة',rep:'د/ أحمد الشاذلي'},{id:'south',name:'المنطقة الجنوبية',rep:'د/ مصطفى موسى'},{id:'riyadh',name:'الرياض',rep:'د/ حسام'}];
const COLL=(colS.exists&&colS.data())||{};const TERMS0=COLL.termsV2?(+COLL.terms||120):120;
const LINES=[];lSnap.docs.forEach(d=>(d.data().list||[]).forEach(l=>LINES.push(l)));
const E={};eSnap.docs.forEach(d=>{const m=d.data().m||{};for(const id in m){const e=m[id];if(!E[id]||(e.at||0)>(E[id].at||0))E[id]=e}});
{const DO=new Set();Object.values(E).forEach(e=>{if(e.dfob&&!e.del)DO.add(e.c)});Object.keys(E).forEach(id=>{const e=E[id];if(e.src==='ob'&&DO.has(e.c))delete E[id]})}

// ===== كشف الحساب (نفس منطق التطبيق: FIFO) =====
const ev=Object.values(E).filter(e=>!e.del);
const ovr={};ev.filter(e=>e.k==='ovr').forEach(e=>{if(!ovr[e.inv]||e.at>ovr[e.inv].at)ovr[e.inv]=e});
const LSof=c=>(CU[c]||{}).ls||SET.ledgerStart||'';
const items={},add=(c,x)=>{(items[c]=items[c]||[]).push(x)};
const INV={};LINES.forEach(l=>{if(/عينات/.test(l.cn||''))return;const o=INV[l.inv]=INV[l.inv]||{k:'inv',inv:l.inv,c:l.c,cn:l.cn,d:l.d,amt:0,ret:l.r};o.amt+=(+l.n||0)+(+l.tx||0)});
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
cur.forEach(o=>seen.add(o.inv));
const keep=[...seen].filter(id=>cur.some(o=>o.inv===id));
const ops=[db.doc('pl/alstate').set({seen:keep,at:Date.now()})];
if(TG&&chat)ops.push(db.doc('pl/tg').set({chat,off:OFF,at:Date.now()},{merge:true}));
if(notesCh)ops.push(db.doc('pl/notes').set({m:NOTES,at:Date.now()}));
if(mapCh){const lim=Date.now()-120*864e5;Object.keys(MAP).forEach(k=>{if(MAP[k].at<lim)delete MAP[k]});ops.push(db.doc('pl/tgmap').set({m:MAP}))}
if(out.length)ops.push(db.doc('pl/alerts').set({list:out.concat(prev.filter(p=>!out.some(q=>q.id===p.id))).slice(0,200),at:Date.now()}));
await Promise.all(ops);
console.log('alert ok','notes',notesCh?1:0,'first',!st,'new',fresh.length,'alerts',out.length,'tg',TG?(chat?'ready':'no-chat'):'no-token');
