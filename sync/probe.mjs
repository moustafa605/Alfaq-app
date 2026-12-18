// فحص مصادر المصروفات في دفترة — أعداد وأشكال وأكواد حسابات فقط (بدون مبالغ)
const SUB=process.env.DAFTRA_SUBDOMAIN, KEY=process.env.DAFTRA_API_KEY;
const sub=SUB.trim().replace(/^https?:\/\//,'').split('.')[0];const base=`https://${sub}.daftra.com/api2`;
const get=async p=>{const r=await fetch(base+p,{headers:{apikey:KEY,Accept:'application/json'}});let j=null;try{j=await r.json()}catch(e){}return{s:r.status,j}};
const keys=o=>o&&typeof o==='object'?Object.keys(o).join(','):typeof o;
async function pages(path,key,max=60){const out=[];for(let p=1;p<=max;p++){const {s,j}=await get(path+(path.includes('?')?'&':'?')+'limit=100&page='+p);if(s!==200){console.log(path,'status',s);break}const d=(j&&j.data)||[];d.forEach(x=>out.push(x[key]||x));if(d.length<100)break}return out}
// 1) المصروفات
const ex=await pages('/expenses.json','Expense');
console.log('expenses:',ex.length);if(ex[0])console.log('expense keys:',keys(ex[0]));
const byM={};ex.forEach(e=>{const m=String(e.date||'').slice(0,7);byM[m]=(byM[m]||0)+1});console.log('expenses per month (count):',JSON.stringify(byM));
const st={};ex.forEach(e=>{st[e.status||'?']=(st[e.status||'?']||0)+1});console.log('status:',JSON.stringify(st));
const jaIds=[...new Set(ex.map(e=>String(e.journal_account_id||'')).filter(Boolean))];console.log('distinct expense journal accounts:',jaIds.length,'| with tax fields:',ex.filter(e=>+e.tax1_value||+e.tax1_id).length);
const cats={};ex.forEach(e=>{cats[e.category||'']=(cats[e.category||'']||0)+1});console.log('categories:',JSON.stringify(cats).slice(0,800));
for(const id of jaIds.slice(0,60)){const {j}=await get('/journal_accounts/'+id+'.json');const a=(j&&j.data&&(j.data.JournalAccount||j.data))||{};console.log(' acct',id,'code',a.code,'|',a.name,'| parent',a.parent_id)}
// 2) القيود: هل سطور قيود المصروفات راجعة في القائمة؟
const {j:jr}=await get('/journals.json?limit=100&page=1');const js=((jr&&jr.data)||[]).map(x=>x.Journal||x);
const T={};js.forEach(x=>{const et=x.entity_type||'manual';const tr=x.JournalTransaction;const n=Array.isArray(tr)?tr.length:tr?Object.keys(tr).length:0;const o=T[et]=T[et]||{n:0,withLines:0};o.n++;if(n)o.withLines++});console.log('journals page1 by type:',JSON.stringify(T));
if(js[0])console.log('journal keys:',keys(js[0]));
// 3) شجرة الحسابات: حسابات تبدأ بـ 5
const ja=await pages('/journal_accounts.json','JournalAccount',40);console.log('journal_accounts listed:',ja.length);if(ja[0])console.log('account keys:',keys(ja[0]));
ja.filter(a=>String(a.code||'').startsWith('5')).forEach(a=>console.log(' 5x',a.code,'|',a.name,'| id',a.id,'| hasTotals',!!(+a.total_debit||+a.total_credit)));
// 4) فلترة قيود حسب الحساب؟
const e5=ja.find(a=>String(a.code||'')==='5201');if(e5){for(const ep of ['/journal_transactions.json?journal_account_id='+e5.id,'/journals.json?journal_account_id='+e5.id]){const {s,j}=await get(ep+'&limit=5');console.log(ep.split('?')[0],'→',s,j&&j.data?(Array.isArray(j.data)?j.data.length+' '+keys(j.data[0]&&(j.data[0].JournalTransaction||j.data[0].Journal||j.data[0])):keys(j.data)):'')}}
