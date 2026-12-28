// Recorre las pantallas del portal en un ancho dado y reporta desbordes horizontales y botones pequeños.
// Uso (desde la raíz del repo): node pruebas/movil/revisar-pantallas.js . /tmp/capturas 390 844
// El 5.º parámetro en 1 omite las capturas y solo imprime el reporte.
// Requiere Playwright (npm i -D playwright). No toca Supabase: usa un cliente falso y los datos de demostración del código.
const {chromium}=require('playwright');
const fs=require('fs'),path=require('path');
const ROOT=process.argv[2], OUT=process.argv[3], W=+process.argv[4]||390, H=+process.argv[5]||844, NOSHOT=process.argv[6]==='1';
const MIME={'.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.html':'text/html'};
const STEPS=[
 ['clientes',"view='clientes';modalTask=null;qm=null"],
 ['cliente',"view='cliente';selClient=store.d.clients[0].id"],
 ...['gestor','gantt','tareas','kpis','biblioteca'].map(t=>['proy-'+t,`view='proyecto';selProject=store.d.projects[0].id;selTab='${t}'`]),
 ...['asig','cal','citas','daily','dir','min'].map(s=>['gest-'+s,`view='gestion';gestSub='${s}'`]),
 ...['op_pendientes','op_agenda','op_kanban','op_desempeno'].map(v=>['me-'+v,`view='${v}'`]),
 ['catalogos',"view='catalogos'"],
 ['modal-tarea',"view='proyecto';selProject=store.d.projects[0].id;selTab='tareas';openTask(store.d.tasks[1].id)"],
 ['form-tarea',"modalTask=null;openTaskForm(store.d.projects[0].id)"],
];
(async()=>{
 const b=await chromium.launch();
 const mobile=W<800;
 const ctx=await b.newContext({viewport:{width:W,height:H},deviceScaleFactor:1,hasTouch:mobile,isMobile:mobile});
 await ctx.route('**/*',r=>{
  const u=r.request().url();
  if(u.includes('supabase-js')) return r.fulfill({body:fs.readFileSync(path.join(__dirname,'supabase-falso.js')),contentType:'text/javascript'});
  if(/\/js\/(core|gestion)\/db-|notion\.js|google-calendar|citas-correo/.test(u)) return r.fulfill({body:'',contentType:'text/javascript'});
  if(u.startsWith('http://localhost')){
   if(u.includes('/js/gestion/app.js')){ // datos de demostración que ya trae el código
    const t=fs.readFileSync(path.join(ROOT,'js/gestion/app.js'),'utf8').replace('return {v:DV,staff:[],clients:[],services:[],tags:[],projects:[],frentes:[],etapas:[],tasks:[],comments:[],payments:[]};','return {v:DV,staff,clients,services,tags,projects,frentes,etapas,tasks,comments,payments};');
    return r.fulfill({body:t,contentType:'text/javascript'});
   }
   let f=path.join(ROOT,decodeURIComponent(new URL(u).pathname));
   if(fs.existsSync(f)&&fs.statSync(f).isDirectory()) f=path.join(f,'index.html');
   if(!fs.existsSync(f)) return r.fulfill({status:404,body:''});
   return r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'text/plain'});
  }
  return r.abort();
 });
 const page=await ctx.newPage();
 const errs=[]; page.on('pageerror',e=>{ if(!/trash/i.test(e.stack||'')) errs.push(e.message); });
 await page.addInitScript(()=>{ window.trashItems=[]; localStorage.setItem('nuwekSession',JSON.stringify({uid:'u_car',exp:Date.now()+9e9})); });
 await page.goto('http://localhost/index.html'); await page.waitForTimeout(1500);
 fs.mkdirSync(OUT,{recursive:true});
 for(const [name,code] of STEPS){
  try{ await page.evaluate(c=>{ eval(c); render(); window.scrollTo(0,0); },code); }catch(e){ console.log(name,'ERROR',e.message.slice(0,120)); continue; }
  await page.waitForTimeout(400);
  const o=await page.evaluate(()=>{
   const W=document.documentElement.clientWidth, sw=document.documentElement.scrollWidth, off=[];
   document.querySelectorAll('#app *,#modal-root *').forEach(e=>{
    const r=e.getBoundingClientRect();
    if(r.width>0&&r.height>0&&(r.right>W+2||r.left<-2)&&getComputedStyle(e).position!=='fixed'){
     let p=e.parentElement,clip=false;
     while(p&&p!==document.body){ if(/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowX)){clip=true;break} p=p.parentElement }
     if(!clip) off.push(e.tagName.toLowerCase()+'.'+String(typeof e.className==='string'?e.className:'').split(' ')[0]+'→'+Math.round(r.right));
    }});
   const small=new Set(); let ns=0;
   document.querySelectorAll('#app button,#app a,#app select,#app input:not([type=hidden]),#modal-root button,#modal-root select,#modal-root input').forEach(e=>{const r=e.getBoundingClientRect(); if(r.width>0&&r.height>0&&(r.height<30||r.width<30)){ns++; small.add(e.tagName.toLowerCase()+'.'+String(e.className).split(' ')[0]+'('+Math.round(r.width)+'x'+Math.round(r.height)+')');}});
   const tiny=[...document.querySelectorAll('#app input,#app select,#app textarea,#modal-root input,#modal-root select,#modal-root textarea')].filter(e=>e.getBoundingClientRect().width>0&&parseFloat(getComputedStyle(e).fontSize)<16).length;
   return {sw,off:[...new Set(off)].slice(0,8),small:ns,ej:[...small].slice(0,6),inputsMenos16px:tiny};
  });
  console.log(name.padEnd(16),JSON.stringify(o));
  if(!NOSHOT) await page.screenshot({path:`${OUT}/${name}.png`,fullPage:true});
 }
 console.log('errores JS:',errs.slice(0,5));
 await b.close();
})();
