(function(root){
'use strict';
const avg=x=>x.reduce((a,b)=>a+b,0)/x.length;
const std=x=>{if(x.length<2)return NaN;const m=avg(x);return Math.sqrt(x.reduce((s,v)=>s+(v-m)**2,0)/(x.length-1));};
const quant=(arr,q)=>{const x=arr.slice().sort((a,b)=>a-b),p=(x.length-1)*q,i=Math.floor(p);return x[i]+(x[Math.min(i+1,x.length-1)]-x[i])*(p-i)};
const sigmoid=x=>1/(1+Math.exp(-Math.max(-30,Math.min(30,x))));
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function nm(fn,initial,steps,max=260){
 const n=initial.length;let p=[initial,...initial.map((_,i)=>initial.map((x,j)=>x+(i===j?steps[i]:0)))].map(x=>({x,f:fn(x)}));
 function ev(x){return {x,f:fn(x)}}
 for(let it=0;it<max;it++){p.sort((a,b)=>a.f-b.f);if(Math.abs(p[n].f-p[0].f)<1e-7)break;const c=initial.map((_,i)=>avg(p.slice(0,n).map(a=>a.x[i]))),w=p[n].x;const r=ev(c.map((x,i)=>2*x-w[i]));if(r.f<p[0].f){const e=ev(c.map((x,i)=>x+2*(r.x[i]-x)));p[n]=e.f<r.f?e:r}else if(r.f<p[n-1].f)p[n]=r;else{const target=r.f<p[n].f?r.x:w;const k=ev(c.map((x,i)=>x+.5*(target[i]-x)));if(k.f<Math.min(p[n].f,r.f))p[n]=k;else for(let j=1;j<=n;j++)p[j]=ev(p[0].x.map((x,i)=>x+.5*(p[j].x[i]-x)))}}p.sort((a,b)=>a.f-b.f);return p[0];
}
function decode(x,kind){
 if(kind==='garch'){const a=sigmoid(x[1])*.998,b=sigmoid(x[2])*(.998-a);return {omega:Math.exp(clamp(x[0],-18,12)),alpha:a,beta:b}}
 return {omega:clamp(x[0],-10,10),alpha:Math.exp(clamp(x[1],-12,1.5)),beta:.998*sigmoid(x[2]),gamma:clamp(x[3],-3,3)};
}
function filter(res,p,kind,initial){let h=Math.max(initial,1e-8),v=[],ll=0,invalid=false;
 for(let i=0;i<res.length;i++){
 if(!Number.isFinite(h)||h<1e-10||h>1e10){invalid=true;break}
 v.push(h);ll+=.5*(Math.log(h)+res[i]**2/h);
 if(kind==='garch')h=p.omega+p.alpha*res[i]**2+p.beta*h;
 else if(kind==='egarch'){const z=res[i]/Math.sqrt(h);const lh=p.omega+p.beta*Math.log(h)+p.alpha*(Math.abs(z)-Math.sqrt(2/Math.PI))+p.gamma*z;if(!Number.isFinite(lh)||lh>23||lh< -23){invalid=true;break}h=Math.exp(lh)}
 else h=.94*h+.06*res[i]**2;
 }
 return {v,ll:invalid?1e100:ll,invalid};
}
function fit(res,kind){
 const initial=Math.max(1e-6,avg(res.map(x=>x*x))),logit=p=>Math.log(p/(1-p));
 const starts=kind==='garch'?[[Math.log(initial*.09),logit(.13),logit(.78/(.998-.13))],[Math.log(initial*.03),logit(.05),logit(.92/(.998-.05))]]:[[.12*Math.log(initial),Math.log(.2),logit(.88/.998),-.1],[.04*Math.log(initial),Math.log(.12),logit(.96/.998),0]];
 const objective=x=>filter(res,decode(x,kind),kind,initial).ll;
 let best=starts.map(x=>nm(objective,x,x.map((_,i)=>i===0?.45:.55),330)).sort((a,b)=>a.f-b.f)[0];
 return {params:decode(best.x,kind),initial,ll:best.f};
}
function calc(rows,c){
 const n=rows.length,w=+c.window,a=+c.annual;
 const nref=c.ref==='year'?Math.min(252,Math.floor(n*.7)):Math.floor(n*(+c.ref/100));
 const rets=rows.map((x,i)=>i?100*Math.log(x.price/rows[i-1].price):null),tr=rets.slice(1,nref),mu=avg(tr),res=rets.slice(1).map(x=>x-mu),train=res.slice(0,nref-1);
 if(train.length<35)throw Error('Trop peu de rendements pour la calibration.');
 const scale=Math.sqrt(a),fitG=fit(train,'garch'),fitE=fit(train,'egarch'),g=filter(res,fitG.params,'garch',fitG.initial).v,e=filter(res,fitE.params,'egarch',fitE.initial).v,ew=filter(res,{},'ewma',fitG.initial).v;
 let enriched=rows.map((x,i)=>({...x,r:rets[i],hist:i>=w?std(rets.slice(i-w+1,i+1))*scale:null,garch:i&&Number.isFinite(g[i-1])?Math.sqrt(g[i-1])*scale:null,egarch:i&&Number.isFinite(e[i-1])?Math.sqrt(e[i-1])*scale:null,ewma:i&&Number.isFinite(ew[i-1])?Math.sqrt(ew[i-1])*scale:null}));
 const ref=enriched.slice(0,nref).map(x=>x.hist).filter(Number.isFinite);
 if(ref.length<10)throw Error('Choisissez une fenêtre historique plus courte ou une référence plus longue.');
 const low=quant(ref,1/3),high=quant(ref,2/3),mean=avg(ref),sd=std(ref);
 let confirmed=null,pending=null,count=0,duration=0,changes=[];
 for(let i=0;i<n;i++){let row=enriched[i];if(!Number.isFinite(row.hist)){row.regime=null;continue}row.regime=row.hist<low?'Faible':row.hist>high?'Élevé':'Modéré';if(row.regime===confirmed){pending=null;count=0;duration++}else{if(row.regime===pending)count++;else{pending=row.regime;count=1}if(count>=3){if(confirmed)changes.push({date:row.date,old:confirmed,new:pending,hist:row.hist,index:i});confirmed=pending;duration=3;pending=null;count=0}else if(confirmed)duration++}row.confirmed=confirmed;row.duration=duration}
 let z=sd>0?(enriched.at(-1).hist-mean)/sd:null;

 return {rows:enriched,low,high,mean,sd,z,changes,nref,params:{garch:fitG.params,egarch:fitE.params},mu,calibrationEnd:rows[nref-1].date};
}

// Chronological backtest, fixed train parameters and non-overlapping forecast blocks.
// Returns and variances use percentage-point units; daily output, annualized in UI.
function normalCDF(x) {
 const z=Math.abs(x),t=1/(1+0.2316419*z);
 const p=Math.exp(-z*z/2)/Math.sqrt(2*Math.PI)*t*(0.319381530+t*(-0.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));
 return x>=0?1-p:p;
}
function egarchLogMGF(a,b){
 const u=a+b,v=a-b;
 const l1=u*u/2+Math.log(Math.max(normalCDF(u),1e-16)),l2=v*v/2+Math.log(Math.max(normalCDF(v),1e-16)),m=Math.max(l1,l2);
 return m+Math.log(Math.exp(l1-m)+Math.exp(l2-m))-a*Math.sqrt(2/Math.PI);
}
function forecastBlock(h,p,kind,horizon){
 if(!Number.isFinite(h)||h<=0)return NaN;
 let sum=0;
 if(kind==='garch'){
  let v=h;
  for(let k=0;k<horizon;k++){sum+=v;v=p.omega+(p.alpha+p.beta)*v;}
 }else{
  let betaPower=1,omegaSum=0,logMGFSum=0;
  for(let k=0;k<horizon;k++){
   const expectedVar=Math.exp(betaPower*Math.log(h)+omegaSum+logMGFSum);
   sum+=expectedVar;
   omegaSum+=p.omega*betaPower;
   logMGFSum+=egarchLogMGF(p.alpha*betaPower,p.gamma*betaPower);
   betaPower*=p.beta;
  }
 }
 return Math.sqrt(sum/horizon);
}
function evaluateOOS(rows,{share=.7,horizon=10}={}){
 const r=rows.slice(1).map((x,i)=>100*Math.log(x.price/rows[i].price));
 const n=r.length,trainCount=Math.floor(n*share),testCount=n-trainCount;
 if(trainCount<60||testCount<horizon)throw Error('Série insuffisante pour une évaluation hors échantillon.');
 const mu=avg(r.slice(0,trainCount)),eps=r.map(x=>x-mu),train=eps.slice(0,trainCount);
 const fits={garch:fit(train,'garch'),egarch:fit(train,'egarch')};
 if(Object.values(fits).some(f=>!Number.isFinite(f.ll)||f.ll>=1e99))throw Error('La calibration des modèles n’a pas convergé vers des valeurs exploitables.');
 const vars={garch:filter(eps,fits.garch.params,'garch',fits.garch.initial).v,egarch:filter(eps,fits.egarch.params,'egarch',fits.egarch.initial).v};
 const blocks=[];
 for(let i=trainCount;i+horizon<=n;i+=horizon){
  // At origin i, last known price is rows[i]. h_i depends on eps[0..i-1] only.
  const real=Math.sqrt(avg(eps.slice(i,i+horizon).map(x=>x*x)));
  const garch=forecastBlock(vars.garch[i],fits.garch.params,'garch',horizon);
  const egarch=forecastBlock(vars.egarch[i],fits.egarch.params,'egarch',horizon);
  if(![real,garch,egarch].every(Number.isFinite))throw Error('Prévisions non finies : cette série ne permet pas une comparaison fiable.');
  blocks.push({origin:rows[i].date,start:rows[i+1].date,end:rows[i+horizon].date,real,garch,egarch});
 }
 if(!blocks.length)throw Error('Aucune fenêtre de test complète.');
 const stats={};for(const k of ['garch','egarch']){
  const err=blocks.map(b=>b[k]-b.real);
  stats[k]={mae:avg(err.map(Math.abs)),rmse:Math.sqrt(avg(err.map(x=>x*x))),bias:avg(err)};
 }
 return {blocks,stats,trainCount,testCount,trainStart:rows[1].date,trainEnd:rows[trainCount].date,testStart:rows[trainCount+1].date,testEnd:rows.at(-1).date,usedTest:blocks.length*horizon,unusedTest:testCount-blocks.length*horizon,horizon,share,params:{garch:fits.garch.params,egarch:fits.egarch.params}};
}
function csvFields(line,sep){let fields=[],f='',quote=false;for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'){if(quote&&line[i+1]==='"'){f+='"';i++}else quote=!quote}else if(c===sep&&!quote){fields.push(f.trim());f=''}else f+=c}fields.push(f.trim());return fields;}
function normal(s){return s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'')}
function dateOf(s){s=s.trim();let m=s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:\s.*|T.*)?$/);if(m)s=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');else{m=s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);if(!m)return null;s=m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0')}const d=new Date(s+'T00:00:00Z');return Number.isNaN(+d)||d.toISOString().slice(0,10)!==s?null:s}
function priceOf(s){s=s.trim().replace(/[\s\u202f\u00a0]/g,'').replace(/[^0-9,.+-]/g,'');if(s.includes('.')&&s.includes(',')){if(s.lastIndexOf(',')>s.lastIndexOf('.'))s=s.replace(/\./g,'').replace(',','.');else s=s.replace(/,/g,'')}else if(s.includes(',')){s=s.replace(',','.')}return +s}
function parseCSV(str){const lines=str.replace(/^\uFEFF/,'').trim().split(/\r?\n/).filter(l=>l.trim());if(lines.length<2)throw Error('Le fichier est vide.');const sep=lines[0].includes(';')?';':lines[0].includes('\t')?'\t':',';const head=csvFields(lines[0],sep).map(normal);let di=head.findIndex(x=>['date','observationdate','datetime','jour','seance','timestamp'].includes(x)),pi=head.findIndex(x=>['close','cloture','coursdecloture','courscloture','prix','price','dernier','last','adjclose','adjclosingprice','masiclose','masi','sp500','dcoilbrenteu','cours','valeur','fermeture','prixdecloture'].includes(x));if(di<0||pi<0)throw Error('Colonnes introuvables : utilisez Date et Close (ou Prix / Dernier / Clôture).');let map=new Map(),rejected=0,duplicates=0;for(const line of lines.slice(1)){const f=csvFields(line,sep),d=dateOf(f[di]||''),price=priceOf(f[pi]||'');if(!d||!Number.isFinite(price)||price<=0){rejected++;continue}if(map.has(d))duplicates++;map.set(d,{date:d,price})}const rows=Array.from(map.values()).sort((a,b)=>a.date.localeCompare(b.date));if(rows.length>15000)throw Error('Maximum 15 000 observations : réduisez la période.');if(rows.length<100)throw Error('Au moins 100 dates valides distinctes sont nécessaires.');return {rows,rejected,duplicates}}
root.VSModel={calc,parseCSV,std,avg,quant,dateOf,evaluateOOS,forecastBlock};if(typeof module!=='undefined')module.exports=root.VSModel;
})(typeof window!=='undefined'?window:globalThis);
