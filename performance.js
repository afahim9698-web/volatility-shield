'use strict';
(function(){
 let current=null,cacheRows=null,perfScale='daily',hover=null,geom=null;
 const colors={real:'#187b75',garch:'#5f79be',egarch:'#b073a6'};
 const scale=()=>perfScale==='daily'?1:Math.sqrt(cfg.annual);
 const isPerf=()=>location.hash==='#performance';
 function sync(){
  if(!isPerf()||!rows.length)return;
  if(cacheRows!==rows){cacheRows=rows;hover=null;try{current=VSModel.evaluateOOS(rows,{share:.7,horizon:10});$('perfResults').hidden=false;$('perfError').hidden=true;$('perfExport').disabled=false}catch(e){current=null;$('perfError').hidden=false;$('perfError').textContent=e.message;$('perfResults').hidden=true;$('perfExport').disabled=true;setText('trainCount','—');setText('testCount','—');setText('trainDates','—');setText('testDates','—');return}}
  if(!current)return;
  setText('perfSubtitle',asset.name+' · comparaison GARCH (1,1) et EGARCH (1,1)');
  setText('trainCount',current.trainCount.toLocaleString('fr-FR')+' rendements');
  setText('testCount',current.testCount.toLocaleString('fr-FR')+' rendements');
  setText('trainDates',fmtDate(current.trainStart,true)+' – '+fmtDate(current.trainEnd,true));
  setText('testDates',fmtDate(current.testStart,true)+' – '+fmtDate(current.testEnd,true));
  setText('perfBlocks',current.blocks.length.toLocaleString('fr-FR'));
  setText('perfUsed',current.usedTest+' / '+current.testCount);
  setText('perfUnit',perfScale==='daily'?'En points de pourcentage de volatilité quotidienne.':'En points de pourcentage de volatilité annualisée.');
  setText('perfGraphDates',fmtDate(current.blocks[0].start,true)+' – '+fmtDate(current.blocks.at(-1).end,true)+' · '+current.blocks.length+' fenêtres de test');
  setText('perfNote','Paramètres fixes estimés par vraisemblance gaussienne et moyenne de calibration constante. Les prévisions de variance à 10 pas sont calculées sous l’hypothèse gaussienne ; aucune valeur future n’est utilisée pour les calculer. '+(current.unusedTest?current.unusedTest+' rendements de fin de série ne forment pas une fenêtre complète et sont exclus. ':'')+(current.blocks.length<10?'Attention : nombre limité de fenêtres, conclusions fragiles. ':'')+'La mesure réalisée est une approximation du risque non directement observable. Les résultats historiques ne garantissent pas les performances futures.');
  const g=current.stats.garch,e=current.stats.egarch,winMae=g.mae<=e.mae?'garch':'egarch',winRmse=g.rmse<=e.rmse?'garch':'egarch';
  const label=k=>k==='garch'?'GARCH (1,1)':'EGARCH (1,1)';
  $('perfMetrics').innerHTML=['garch','egarch'].map(k=>'<tr><td><strong>'+label(k)+'</strong></td><td class="'+(k===winMae?'best':'')+'">'+nfmt(current.stats[k].mae*scale(),3)+'</td><td class="'+(k===winRmse?'best':'')+'">'+nfmt(current.stats[k].rmse*scale(),3)+'</td></tr>').join('');
  $('perfVerdict').innerHTML=winMae===winRmse?'<strong>'+label(winMae)+' obtient les erreurs les plus faibles.</strong><br>Sur cette période de test et selon ces deux critères, ses prévisions sont les plus proches des observations.':'<strong>Les critères ne convergent pas.</strong><br>'+label(winMae)+' minimise la MAE ; '+label(winRmse)+' minimise la RMSE.';
  document.querySelectorAll('#perfScales button').forEach(b=>b.classList.toggle('active',b.dataset.scale===perfScale));
  draw();
 }
 function draw(){
  if(!current||!isPerf())return;
  const a=current.blocks,area=$('perfChartArea'),canvas=$('perfCanvas'),w=area.clientWidth,h=area.clientHeight;if(!w||!h)return;
  const dpr=Math.min(2,window.devicePixelRatio||1);canvas.width=w*dpr;canvas.height=h*dpr;
  const c=canvas.getContext('2d');c.scale(dpr,dpr);
  const left=w<500?43:55,right=18,top=15,bottom=35,pw=w-left-right,ph=h-top-bottom,s=scale(),max=Math.max(...a.flatMap(v=>[v.real*s,v.garch*s,v.egarch*s])),step=nice(Math.max(max,.01)*1.08/5),yMax=step*Math.ceil(Math.max(max,.01)*1.08/step);
  const x=i=>left+i/Math.max(a.length-1,1)*pw,y=v=>top+(yMax-v*s)/yMax*ph;geom={w,left,pw,x,y};
  c.font='12px system-ui';c.textBaseline='middle';c.textAlign='right';c.fillStyle='#637686';c.strokeStyle='#dbe4e9';c.lineWidth=1;
  for(let i=0;i<=Math.round(yMax/step);i++){let yy=top+(yMax-i*step)/yMax*ph;c.setLineDash([3,4]);c.beginPath();c.moveTo(left,yy);c.lineTo(w-right,yy);c.stroke();c.setLineDash([]);c.fillText(nfmt(i*step,step<1?2:step%1?1:0)+' %',left-6,yy)}
  const n=Math.min(a.length,w<500?4:6);
  c.textBaseline='top';
  for(let i=0;i<n;i++){let k=n===1?0:Math.round((a.length-1)*i/(n-1));c.textAlign=i===0?'left':i===n-1?'right':'center';c.fillText(fmtMonth(a[k].end),x(k),h-bottom+12)}
  for(const key of ['real','garch','egarch']){
   c.beginPath(); c.lineWidth=key==='real'?2.5:2; c.strokeStyle=colors[key];c.lineJoin='round';c.lineCap='round';c.setLineDash(key==='real'?[]:key==='garch'?[7,4]:[3,4]);
   a.forEach((b,i)=>i?c.lineTo(x(i),y(b[key])):c.moveTo(x(i),y(b[key])));c.stroke();c.setLineDash([]);
   if(a.length<6){for(let i=0;i<a.length;i++){c.fillStyle=colors[key];c.beginPath();c.arc(x(i),y(a[i][key]),3,0,2*Math.PI);c.fill()}}
  }
  if(hover!==null&&a[hover]){
   const xx=x(hover);c.strokeStyle='#637686';c.lineWidth=1;c.setLineDash([3,3]);c.beginPath();c.moveTo(xx,top);c.lineTo(xx,h-bottom);c.stroke();c.setLineDash([]);
   for(const key of ['real','garch','egarch']){c.fillStyle=colors[key];c.beginPath();c.arc(xx,y(a[hover][key]),4.5,0,Math.PI*2);c.fill();c.strokeStyle='#fff';c.lineWidth=1.5;c.stroke()}
  }
 }
 function showTooltip(){
  if(!current||!geom||hover===null)return;const b=current.blocks[hover],t=$('perfTooltip'),s=scale();if(!b)return;
  t.hidden=false;t.innerHTML='<strong>'+fmtDate(b.start,true)+' – '+fmtDate(b.end,true)+'</strong><br>Origine : '+fmtDate(b.origin,true)+'<br>Réalisée : '+pct(b.real*s)+'<br>GARCH : '+pct(b.garch*s)+'<br>EGARCH : '+pct(b.egarch*s);
  t.style.left=Math.max(3,Math.min(geom.w-235,geom.x(hover)+9))+'px';t.style.top='12px';
 }
 $('perfChartArea').addEventListener('pointermove',ev=>{if(!current||!geom)return;const xx=ev.clientX-$('perfChartArea').getBoundingClientRect().left;hover=Math.round(Math.max(0,Math.min(1,(xx-geom.left)/geom.pw))*(current.blocks.length-1));draw();showTooltip()});
 $('perfChartArea').addEventListener('pointerleave',()=>{hover=null;$('perfTooltip').hidden=true;draw()});
 $('perfChartArea').addEventListener('keydown',e=>{if(!current||!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();hover=Math.max(0,Math.min(current.blocks.length-1,(hover??0)+(e.key==='ArrowRight'?1:-1)));draw();showTooltip()});
 document.querySelectorAll('#perfScales button').forEach(b=>b.onclick=()=>{perfScale=b.dataset.scale;hover=null;$('perfTooltip').hidden=true;sync()});
 $('perfExport').onclick=()=>{if(!current)return;const s=scale(),body=current.blocks.map(b=>[b.origin,b.start,b.end,b.real*s,b.garch*s,b.egarch*s].join(',')).join('\n');download('ForecastOrigin,PeriodStart,PeriodEnd,Realized_'+perfScale+'_pct,GARCH_'+perfScale+'_pct,EGARCH_'+perfScale+'_pct\n'+body,filename()+'-performance-'+perfScale+'.csv')};
 function route(){
  const perf=isPerf(),wasPerf=!$('performance').hidden;$('dashboardView').hidden=perf;$('performance').hidden=!perf;
  const h=location.hash||'#dashboard';document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('current',a.getAttribute('href')===h));
  if(perf){sync();window.scrollTo(0,0);requestAnimationFrame(draw)}
  else if(wasPerf){requestAnimationFrame(()=>{const target=document.getElementById(h.slice(1));if(target)target.scrollIntoView();else window.scrollTo(0,0);drawChart()})}
 }
 new ResizeObserver(draw).observe($('perfChartArea'));
 window.addEventListener('hashchange',route);
 window.VSPerformance={sync};
 route();
})();
