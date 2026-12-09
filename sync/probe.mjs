// فحص ربط حسابات السندات بالعملاء — أعداد وأشكال فقط
const SUB=process.env.DAFTRA_SUBDOMAIN, KEY=process.env.DAFTRA_API_KEY;
const sub=SUB.trim().replace(/^https?:\/\//,'').split('.')[0];const base=`https://${sub}.daftra.com/api2`;
const get=async p=>{const r=await fetch(base+p,{headers:{apikey:KEY,Accept:'application/json'}});let j=null;try{j=await r.json()}catch(e){}return{s:r.status,j}};
function shape(o,d=0){if(o===null)return 'null';if(Array.isArray(o))return o.length?'['+shape(o[0],d)+'] x'+o.length:'[]';if(typeof o==='object'){if(d>4)return '{…}';return '{'+Object.keys(o).map(x=>x+':'+shape(o[x],d+1)).join(', ')+'}'}return typeof o}
const norm=s=>String(s||'').replace(/[إأآا]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/[^\p{L}\p{N}]/gu,'');
const cl=[];for(let p=1;p<=30;p++){const {j}=await get('/clients.json?limit=100&page='+p);const d=(j&&j.data)||[];d.forEach(x=>cl.push(x.Client));if(d.length<100)break}
const names=new Set(cl.map(c=>norm(c.business_name)).filter(Boolean)),nums=new Set(cl.map(c=>c.client_number)),ids=new Set(cl.map(c=>String(c.id)));
const inc=[];for(let p=1;p<=5;p++){const {j}=await get('/incomes.json?limit=100&page='+p);const d=(j&&j.data)||[];d.forEach(x=>inc.push(x.Income));if(d.length<100)break}
const ja=[...new Set(inc.map(i=>String(i.journal_account_id)))];
for(const ep of ['/journal_accounts','/journal_accounts.json','/accounts.json','/journals.json']){const {s,j}=await get(ep+(ep.includes('?')?'':'?limit=1'));console.log(ep,'→',s,j?shape(j).slice(0,700):'')}
let match={byName:0,byNum:0,byEntity:0,checked:0,shape:''};
for(const id of ja.slice(0,40)){const {s,j}=await get('/journal_accounts/'+id+'.json');if(s!==200||!j)continue;match.checked++;const a=(j.data&&(j.data.JournalAccount||j.data))||{};if(!match.shape)match.shape=shape(a).slice(0,700);
  if(names.has(norm(a.name)))match.byName++;if([a.code,a.number,a.account_number].some(x=>x&&nums.has(String(x).padStart(6,'0'))))match.byNum++;if(a.entity_id&&ids.has(String(a.entity_id)))match.byEntity++}
console.log('journal accounts in incomes:',ja.length,'| fetched:',match.checked,'| name=client:',match.byName,'| code=client number:',match.byNum,'| entity=client id:',match.byEntity);
console.log('journal account shape:',match.shape);
