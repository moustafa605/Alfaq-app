// فحص صنف معين في دفترة — الاسم والحالة فقط (بدون كميات أو أسعار)
const SUB=process.env.DAFTRA_SUBDOMAIN, KEY=process.env.DAFTRA_API_KEY;
const sub=SUB.trim().replace(/^https?:\/\//,'').split('.')[0];const base=`https://${sub}.daftra.com/api2`;
const get=async p=>{const r=await fetch(base+p,{headers:{apikey:KEY,Accept:'application/json'}});let j=null;try{j=await r.json()}catch(e){}return{s:r.status,j}};
const out=[];for(let p=1;p<=40;p++){const {s,j}=await get('/products.json?limit=100&page='+p);if(s!==200)break;const d=(j&&j.data)||[];d.forEach(x=>out.push(x.Product||x));if(d.length<100)break}
console.log('products total:',out.length);
out.filter(p=>/sun|screen|صن|شمس|spf/i.test(String(p.name)+' '+String(p.product_code))).forEach(p=>console.log('MATCH |',p.name,'| code',p.product_code,'| deactivate',p.deactivate,'| type',p.type,'| track_stock',p.track_stock,'| hasStock',(+p.stock_balance||0)>0,'| created',String(p.created||'').slice(0,10)));
out.filter(p=>/q.?derm/i.test(String(p.name))).forEach(p=>console.log('QDERM |',p.name,'| deactivate',p.deactivate,'| type',p.type,'| track',p.track_stock));
