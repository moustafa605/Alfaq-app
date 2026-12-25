// فحص: سندات القبض بتاريخ معين — أرقام وحالات فقط (بدون أسماء أو مبالغ)
const SUB=process.env.DAFTRA_SUBDOMAIN, KEY=process.env.DAFTRA_API_KEY;
const sub=SUB.trim().replace(/^https?:\/\//,'').split('.')[0];const base=`https://${sub}.daftra.com/api2`;
const get=async p=>{const r=await fetch(base+p,{headers:{apikey:KEY,Accept:'application/json'}});let j=null;try{j=await r.json()}catch(e){}return{s:r.status,j}};
const D=['2026-12-24','2026-12-25'];const out=[];
for(let p=1;p<=40;p++){const {s,j}=await get('/incomes.json?limit=100&page='+p+'&order=id%20desc');if(s!==200){console.log('status',s);break}const d=(j&&j.data)||[];
  d.forEach(x=>{const i=x.Income||x;if(D.includes(String(i.date)))out.push(i)});if(d.length<100)break;if(d.every(x=>String((x.Income||x).date)<'2026-12-20'))break}
for(const i of out){const ja=String(i.journal_account_id||'');let et='',has=false;if(ja){const r=await get('/journal_accounts/'+ja+'.json');const a=r.j&&r.j.data&&(r.j.data.JournalAccount||r.j.data);et=String((a&&a.entity_type)||'');has=!!(a&&a.entity_id)}
  console.log('rc',i.id,'date',i.date,'status',i.status,'client',i.client_id?'yes':'no','ja',ja?'yes':'no','jaEntity',et||'-',has?'linked':'-','amt1000',Math.abs(+i.amount-1000)<0.01?'Y':'n','modified',String(i.modified||'').slice(0,16),'created',String(i.created||'').slice(0,16))}
console.log('total',out.length);
