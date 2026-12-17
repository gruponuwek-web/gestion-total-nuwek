/* ============================================================
   Liquid Glass Pro · capa de interacción opcional
   - init() / destroy() idempotentes.
   - Nunca sustituye lógica de negocio: solo envuelve funciones reales
     (pinSubmit, render, navegación) y decora el DOM posterior.
   - Al revertir: quita observers, listeners, canvas, hooks y nodos inyectados.
   ============================================================ */
(function(){
  'use strict';
  if(typeof window==='undefined'||typeof document==='undefined') return;

  var KEY='nuwekUiTheme';
  var KEYG='nuwekUiThemeGlobal';
  var PREVIEW='preview/liquid-glass-demo.html';
  var SHOTS=[
    ['login','Inicio de sesión','preview/img/login.jpg'],
    ['pin','Bloqueo por perfil','preview/img/pin.jpg'],
    ['pendientes','Mis pendientes','preview/img/pendientes.jpg'],
    ['clientes','Clientes','preview/img/clientes.jpg'],
    ['cobranza','Cobranza','preview/img/cobranza.jpg'],
    ['gestion','Gestión','preview/img/gestion.jpg'],
    ['catalogos','Catálogos','preview/img/catalogos.jpg']
  ];
  var reduced=function(){ try{ return !!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches); }catch(e){ return false; } };
  var state={started:false,bound:false,prefLoaded:false,observer:null,previewObserver:null,raf:0,moveRaf:0,decorRaf:0,
    ctx:null,particles:[],listeners:[],hooks:[],splash:null,cmd:null,cmdItems:[],cmdIdx:0,
    confirm:null,preview:null,previewLive:false,previewIndex:0,openGsel:null,gselMenus:[],pinUser:null,viewTimer:0,lastView:null,syncTimer:0};

  function q(sel,root){ return (root||document).querySelector(sel); }
  function qa(sel,root){ return Array.prototype.slice.call((root||document).querySelectorAll(sel)); }
  function active(){ return document.documentElement.getAttribute('data-ui-theme')==='liquid-glass'; }
  function lsGet(global){ try{ return localStorage.getItem(global?KEYG:KEY)||''; }catch(e){ return ''; } }
  function lsSet(v,global){
    try{
      var key=global?KEYG:KEY;
      if(v) localStorage.setItem(key,v); else localStorage.removeItem(key);
      if(global){ if(v) localStorage.setItem(KEY,v); else localStorage.removeItem(KEY); }
    }catch(e){}
  }
  function storedTheme(){ return lsGet(true)||lsGet()||'clasico'; }
  function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function el(tag,cls,html){
    var n=document.createElement(tag);
    if(cls) n.className=cls;
    if(html!=null) n.innerHTML=html;
    n.setAttribute('data-lg',String(cls||tag).split(' ')[0]);
    return n;
  }
  function on(target,type,fn,opts){
    try{ target.addEventListener(type,fn,opts); state.listeners.push([target,type,fn,opts]); }catch(e){}
  }
  function getSession(){ try{ return (typeof session!=='undefined'&&session)||window.session||null; }catch(e){ return window.session||null; } }
  function hasRoles(){
    try{
      if(!getSession()) return false;
      if(typeof window.canFor!=='function') return false;
      if(typeof store==='undefined'||!store.d||!(store.d.staff||[]).length) return false;
      if(typeof PERM_KEYS!=='undefined'&&!PERM_KEYS.some(function(k){ return k[0]==='ui.theme.manage'; })) return false;
      return true;
    }catch(e){ return false; }
  }
  function localMode(){ return !hasRoles(); }
  function canWriteGlobal(){ return hasRoles()&&lgCanManage(); }

  /* ---------------------------------------------------------------- toast */
  function lgToast(msg){
    try{
      var old=q('.lg-toast'); if(old&&old.parentNode) old.parentNode.removeChild(old);
      var t=el('div','lg-toast','<span aria-hidden="true">✨</span> '+esc(msg));
      t.style.cssText='position:fixed;right:22px;bottom:22px;z-index:6000;max-width:min(390px,calc(100vw - 32px));padding:12px 16px;border-radius:14px;color:#fff;background:rgba(20,38,30,.94);border:1px solid rgba(255,255,255,.42);box-shadow:0 20px 45px -18px rgba(15,29,23,.7);font:600 .84rem Inter,system-ui,sans-serif';
      document.body.appendChild(t);
      setTimeout(function(){ if(t.parentNode) t.parentNode.removeChild(t); },3400);
    }catch(e){}
  }

  /* ---------------------------------------------------------------- tema */
  function applyTheme(yes,opts){
    opts=opts||{};
    var html=document.documentElement;
    if(yes) html.setAttribute('data-ui-theme','liquid-glass');
    else html.removeAttribute('data-ui-theme');
    var global=opts.global===true||(opts.global!==false&&canWriteGlobal());
    lsSet(yes?'liquid-glass':'clasico',global);
    try{ if(typeof store!=='undefined'&&store.setSetting) store.setSetting('ui_theme',yes?'liquid-glass':'clasico'); }catch(e){}
    if(yes) init(); else destroy();
    if(opts.render&&typeof window.render==='function') window.render();
    if(opts.toast) lgToast(yes?(global?'Diseño Liquid Glass Pro implementado en todo el sistema.':'Diseño Liquid Glass Pro activado solo en este navegador.')
      :(global?'Volviste al diseño anterior. Tus datos y permisos no cambian.':'Volviste al diseño anterior en este navegador.'));
  }
  function lgSetTheme(yes){
    if(yes===active()){ lgToast(yes?'Liquid Glass Pro ya estaba activo.':'Ya estabas en el diseño anterior.'); return; }
    if(localMode()) lgToast('No hay roles utilizables: el cambio se guarda solo en este navegador.');
    else if(!lgCanManage()){ lgToast('Pide a un administrador con permiso «Administrar apariencia» que cambie el diseño.'); return; }
    applyTheme(!!yes,{render:true,toast:true});
    persistTheme(!!yes);
  }
  function persistTheme(yes){
    if(localMode()){ lgToast('Guardado por usuario en este navegador; no se puede sincronizar sin roles.'); return; }
    try{
      if(typeof sb==='undefined'||!sb) return;
      var p=sb.from('ui_settings').upsert({key:'ui_theme',value:yes?'liquid-glass':'clasico',updated_at:new Date().toISOString()});
      Promise.resolve(p).then(function(r){ if(r&&r.error) throw r.error; })
        .catch(function(){ lgToast('El tema se aplicó aquí; no se pudo sincronizar. Ejecuta sql/liquid-glass.sql en Supabase.'); });
    }catch(e){ lgToast('El tema se aplicó aquí; no se pudo sincronizar. Ejecuta sql/liquid-glass.sql en Supabase.'); }
  }
  function loadPreference(){
    var wantLocal=storedTheme()==='liquid-glass';
    if(wantLocal!==active()) applyTheme(wantLocal,{render:true,global:false});
    try{
      if(typeof sb==='undefined'||!sb) return;
      var qb=sb.from('ui_settings').select('value').eq('key','ui_theme');
      var p=(typeof qb.maybeSingle==='function')?qb.maybeSingle():qb;
      Promise.resolve(p).then(function(r){
        if(r&&r.error) throw r.error;
        if(!r||!r.data||!r.data.value) return;
        var want=r.data.value==='liquid-glass', g=true;
        lsSet(want?'liquid-glass':'clasico',g);
        if(want!==active()) applyTheme(want,{render:true,global:g});
      }).catch(function(){ /* sin tabla aún: se respeta la preferencia local */ });
    }catch(e){}
  }
  function ensureSync(){ if(state.syncTimer) return; state.syncTimer=window.setInterval(loadPreference,60000); }

  /* ---------------------------------------------------------------- fondo */
  function injectBg(){
    if(q('.lg-bg')) return;
    var bg=el('div','lg-bg','<i class="lg-orb a"></i><i class="lg-orb b"></i><i class="lg-orb c"></i>');
    var cv=el('canvas','lg-particles');
    bg.appendChild(cv);
    var cur=el('div','lg-cursor');
    document.body.insertBefore(bg,document.body.firstChild);
    document.body.appendChild(cur);
    state.ctx=(cv.getContext&&cv.getContext('2d'))||null;
    resizeParticles();
    if(!reduced()){
      for(var i=0;i<34;i++) state.particles.push({x:Math.random()*window.innerWidth,y:Math.random()*window.innerHeight,
        r:Math.random()*1.6+.5,s:Math.random()*.24+.08,a:Math.random()*.35+.1});
      state.raf=window.requestAnimationFrame(loop);
    }
  }
  function resizeParticles(){
    var cv=q('.lg-particles'); if(!cv) return;
    cv.width=window.innerWidth; cv.height=window.innerHeight;
  }
  function loop(){
    if(!state.started||!active()||document.hidden){ state.raf=0; return; }
    var cv=q('.lg-particles'), c=state.ctx;
    if(cv&&c){
      c.clearRect(0,0,cv.width,cv.height);
      for(var i=0;i<state.particles.length;i++){
        var p=state.particles[i]; p.y-=p.s; if(p.y<-4){ p.y=cv.height+4; p.x=Math.random()*cv.width; }
        c.beginPath(); c.arc(p.x,p.y,p.r,0,Math.PI*2); c.fillStyle='rgba(31,58,46,'+p.a+')'; c.fill();
      }
    }
    state.raf=window.requestAnimationFrame(loop);
  }

  /* ---------------------------------------------------------------- hooks */
  function wrapFn(name,make){
    var orig=window[name];
    if(typeof orig!=='function'||orig.__lgWrapped) return;
    var wrapped=make(orig);
    wrapped.__lgWrapped=true; wrapped.__lgOrig=orig;
    window[name]=wrapped;
    state.hooks.push({name:name,orig:orig});
  }
  function wrapHooks(){
    if(state.hooks.length) return;
    /* 60 ms tras el 6.º dígito: el PIN real se valida igual, solo se retrasa el cambio de pantalla. */
    wrapFn('pinSubmit',function(orig){
      return function(){
        var had=!!getSession(), args=arguments;
        setTimeout(function(){
          try{ orig.apply(window,args); } finally { if(!had&&getSession()) lgSplash(); }
        },60);
      };
    });
    /* entrada animada al cambiar de interfaz: se detecta por render(), así también
       cubre las vistas que se abren sin pasar por go() (Gestión, Agenda, Kanban…). */
    wrapFn('render',function(orig){
      return function(){
        var r=orig.apply(window,arguments), k=viewKey();
        if(state.lastView!==null&&k!==state.lastView) viewIn();
        state.lastView=k;
        return r;
      };
    });
    state.lastView=viewKey();
  }
  function viewKey(){
    var k='';
    try{ if(typeof view!=='undefined') k+=view; }catch(e){}
    try{ if(typeof cpView!=='undefined') k+='|'+cpView; }catch(e){}
    return k;
  }
  /* una sola animación por cambio de vista: el nodo es nuevo en cada redibujado */
  function viewIn(){
    var root=q('.cp-body')||q('#app .wrap');
    if(!root||!root.classList) return;
    root.classList.remove('lg-view-in');
    void root.offsetWidth;
    root.classList.add('lg-view-in');
    if(state.viewTimer) window.clearTimeout(state.viewTimer);
    state.viewTimer=window.setTimeout(function(){
      root.classList.remove('lg-view-in'); state.viewTimer=0;
    },900);
  }
  function lgSplash(){
    if(!active()||state.splash||!document.body) return;
    var nm='Nuwek';
    try{ if(typeof store!=='undefined'&&store.person&&store.person(currentUser)) nm=(store.person(currentUser).name||nm).split(' ')[0]; }catch(e){}
    var s=el('div','lg-splash','<div class="lg-splash-core" data-lg="lg-splash-core">'+
      '<div class="lg-splash-logo" data-lg="lg-splash-logo">N</div>'+
      '<h2><span>Bienvenido,</span> <em>'+esc(nm)+'</em></h2>'+
      '<div class="lg-splash-bar" data-lg="lg-splash-bar"><i></i></div></div>');
    document.body.appendChild(s); state.splash=s;
    void s.offsetWidth;
    s.classList.add('lg-splash-in');
    var wait=reduced()?0:380, close=reduced()?1:420;
    setTimeout(function(){
      placeGlider();
      s.classList.add('lg-splash-out');
      /* el cierre se retira por tiempo, no por el fin de la animación: nunca se queda pegado */
      setTimeout(function(){
        if(s.parentNode) s.parentNode.removeChild(s);
        if(state.splash===s) state.splash=null;
      },close);
    },wait);
  }

  /* ---------------------------------------------------------------- decorado */
  function decorate(){
    if(!active()||!state.started) return;
    decorLogin(); decorPin(); decorNav(); fallbackCatCard(); wrapSelects(); lazyPreviews(); placeGlider();
  }
  function decorLogin(){
    var wrap=q('.login-wrap'); if(!wrap) return;
    if(!wrap.querySelector('.lg-login-overlay')){
      wrap.insertAdjacentHTML('afterbegin','<div class="lg-login-overlay" data-lg="lg-login-overlay"></div>'+
        '<div class="lg-login-rings" data-lg="lg-login-rings"><svg viewBox="0 0 800 800" aria-hidden="true">'+
        '<circle class="r1" cx="400" cy="400" r="380"/><circle class="r2" cx="400" cy="400" r="300"/>'+
        '<circle class="r3" cx="400" cy="400" r="220"/><g class="sat"><circle cx="400" cy="20" r="4"/></g></svg></div>'+
        '<div class="lg-login-head" data-lg="lg-login-head"><span class="lg-login-brand"><span class="lg-logo">N</span>NUWEK</span>'+
        '<h1 class="lg-login-title">Bienvenido de nuevo</h1><div class="lg-login-sub">Selecciona tu perfil para iniciar sesión</div></div>');
    }
    /* cada avatar: nombre debajo, color estable para las iniciales y entrada escalonada */
    qa('.login-pill').forEach(function(b,i){
      b.classList.add('lg-pill');
      b.style.setProperty('--lg-i',String(i));
      var full=(b.getAttribute('title')||'').trim(), first=full.split(/\s+/)[0]||'';
      if(first&&!q('.lg-av-name',b)) b.insertAdjacentHTML('beforeend','<span class="lg-av-name" data-lg="lg-av-name">'+esc(first)+'</span>');
      if(!b.getAttribute('data-lg-hue')){
        var s=0; for(var j=0;j<full.length;j++) s=(s*31+full.charCodeAt(j))%360;
        b.style.setProperty('--lg-hue',String(s)); b.setAttribute('data-lg-hue','1');
      }
    });
  }
  function decorPin(){
    var card=q('.pin-card');
    if(!card){ state.pinUser=null; return; }
    if(card.getAttribute('data-lg-pin')) return;   // mismo nodo ya decorado
    var uid=null; try{ uid=(typeof loginUser!=='undefined'&&loginUser)||null; }catch(e){}
    card.setAttribute('data-lg-pin','1'); card.classList.add('pin-modal');
    card.insertAdjacentHTML('afterbegin','<div class="lg-pin-brand" data-lg="lg-pin-brand"><span class="lg-logo">N</span>NUWEK</div>');
    /* cada dígito redibuja la tarjeta: la entrada solo se anima al abrir el PIN, no al teclear */
    if(uid&&state.pinUser===uid) card.classList.add('lg-pin-settled');
    if(uid) state.pinUser=uid;
  }
  function decorNav(){
    var nav=q('.topbar .nav')||q('.cp-nav2'); if(!nav) return;
    if(!nav.querySelector('.lg-glider')) nav.insertAdjacentHTML('afterbegin','<span class="lg-glider" data-lg="lg-glider"></span>');
  }
  function placeGlider(){
    var nav=q('.topbar .nav')||q('.cp-nav2'), gl=nav&&nav.querySelector('.lg-glider');
    if(!nav||!gl) return;
    var b=nav.querySelector('button.active'), sl=nav.scrollLeft;
    if(!b||!b.offsetWidth){ gl.style.opacity='0'; return; }
    /* misma posición y mismo ancho → no se vuelve a animar (antes se reanimaba en cada cambio del DOM y "brincaba") */
    var sig=b.offsetLeft+':'+b.offsetWidth+':'+nav.clientWidth;
    if(gl._lgSig===sig) return;
    var first=!gl._lgSig; gl._lgSig=sig;
    if(first) gl.style.transition='none';
    gl.style.opacity='1';
    gl.style.width=b.offsetWidth+'px';
    gl.style.transform='translateX('+b.offsetLeft+'px)';
    if(first){ void gl.offsetWidth; gl.style.transition=''; }
    /* mover la isla no debe desplazar sola la barra de botones */
    if(nav.scrollLeft!==sl) nav.scrollLeft=sl;
  }
  function fallbackCatCard(){
    var old=q('.cat-empty');
    if(old&&typeof window.lgCatalogCard==='function') old.outerHTML=window.lgCatalogCard();
  }

  /* ---------------------------------------------------------------- selects */
  function optionLabel(sel){
    var o=sel.options&&sel.options[sel.selectedIndex]; return o?o.textContent.trim():'—';
  }
  /* el menú vive fuera del contenido (en <body>): así no lo borra un redibujado del portal,
     no lo recorta ninguna tarjeta y su posición fija siempre corresponde a la pantalla. */
  function closeOpenGsel(){
    var en=state.openGsel; if(!en) return;
    state.openGsel=null;
    try{ en.close(); }catch(e){}
  }
  function pruneGsel(){
    state.gselMenus=state.gselMenus.filter(function(en){
      if(document.documentElement.contains(en.wrap)) return true;
      if(state.openGsel&&state.openGsel.wrap===en.wrap) state.openGsel=null;
      try{ en.close(); }catch(e){}
      if(en.menu.parentNode) en.menu.parentNode.removeChild(en.menu);
      return false;
    });
  }
  function wrapSelects(){
    pruneGsel();
    qa('select:not([multiple])').forEach(function(sel){
      if(sel.getAttribute('data-lg-select')||sel.closest('.lg-gsel')||sel.disabled) return;
      if(sel.closest('[hidden]')||sel.offsetWidth===0&&sel.offsetHeight===0) return;
      var wrap=el('span','lg-gsel');
      if(sel.parentNode) sel.parentNode.insertBefore(wrap,sel); else return;
      wrap.appendChild(sel); sel.setAttribute('data-lg-select','1');
      var btn=el('button','lg-gsel-btn','<span class="lg-gsel-label"></span>'+
        '<svg class="lg-gsel-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>');
      btn.type='button';
      btn.setAttribute('aria-haspopup','listbox');
      var menu=el('div','lg-gsel-menu','<span class="lg-gsel-hl"></span>');
      menu.style.display='none'; menu.setAttribute('role','listbox'); menu.setAttribute('tabindex','-1');
      wrap.appendChild(btn);
      document.body.appendChild(menu);
      var en={wrap:wrap,menu:menu,close:null}, track=false, hi=0;

      function sync(){
        q('.lg-gsel-label',btn).textContent=optionLabel(sel);
        qa('.lg-gsel-item',menu).forEach(function(it,i){ it.classList.toggle('sel',i===sel.selectedIndex); });
      }
      function setHi(i){
        var items=qa('.lg-gsel-item',menu); if(!items.length) return;
        hi=(i+items.length)%items.length;
        items.forEach(function(it,j){ it.classList.toggle('hi',j===hi); });
        var it=items[hi], hl=q('.lg-gsel-hl',menu);
        if(it&&hl){ hl.style.height=it.offsetHeight+'px'; hl.style.transform='translateY('+it.offsetTop+'px)'; hl.style.opacity='1'; }
      }
      function place(){
        var r=btn.getBoundingClientRect();
        var vw=window.innerWidth||document.documentElement.clientWidth, vh=window.innerHeight||document.documentElement.clientHeight;
        menu.style.minWidth=Math.min(320,Math.max(180,r.width))+'px';
        var mw=menu.offsetWidth||Math.min(320,Math.max(180,r.width)), mh=menu.offsetHeight||0;
        var left=Math.max(8,Math.min(r.left,vw-mw-8));
        var below=r.bottom+6, above=r.top-6-mh;
        menu.style.left=left+'px';
        menu.style.top=((below+mh>vh-8&&above>8)?above:below)+'px';
      }
      function close(){
        menu.style.display='none'; wrap.classList.remove('open');
        if(state.openGsel===en) state.openGsel=null;
        if(track){ window.removeEventListener('scroll',place,true); window.removeEventListener('resize',place); track=false; }
      }
      en.close=close;
      function open(){
        closeOpenGsel();
        sync(); setHi(sel.selectedIndex>=0?sel.selectedIndex:0);
        menu.style.display='block'; wrap.classList.add('open');
        place(); state.openGsel=en;
        try{ menu.focus({preventScroll:true}); }catch(e){ try{ menu.focus(); }catch(_){} }
        if(!track){ window.addEventListener('scroll',place,true); window.addEventListener('resize',place); track=true; }
      }
      function choose(i){
        if(!sel.options||!sel.options[i]) return;
        sel.selectedIndex=i; sync(); close();
        try{ sel.dispatchEvent(new Event('change',{bubbles:true})); }catch(e){}
      }
      qa('option',sel).forEach(function(opt,i){
        var it=el('div','lg-gsel-item'+(i===sel.selectedIndex?' sel':''),
          '<span>'+esc(opt.textContent.trim())+'</span><svg class="lg-gsel-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4"><path d="M5 12.5l4.5 4.5L19 7"/></svg>');
        it.setAttribute('role','option');
        it.addEventListener('mouseenter',function(){ setHi(i); });
        it.addEventListener('click',function(){ choose(i); });
        menu.appendChild(it);
      });
      btn.addEventListener('click',function(e){ e.stopPropagation(); if(menu.style.display==='block') close(); else open(); });
      btn.addEventListener('keydown',function(e){
        if(['ArrowDown','ArrowUp','Enter',' '].indexOf(e.key)>=0){ e.preventDefault(); open(); }
      });
      menu.addEventListener('keydown',function(e){
        if(e.key==='ArrowDown'){ e.preventDefault(); setHi(hi+1); }
        else if(e.key==='ArrowUp'){ e.preventDefault(); setHi(hi-1); }
        else if(e.key==='Enter'){ e.preventDefault(); choose(hi); btn.focus(); }
        else if(e.key==='Escape'){ e.preventDefault(); close(); btn.focus(); }
      });
      sel.addEventListener('change',sync);
      sync();
      state.gselMenus.push(en);
    });
  }
  function unwrapSelects(){
    closeOpenGsel();
    state.gselMenus.forEach(function(en){ if(en.menu.parentNode) en.menu.parentNode.removeChild(en.menu); });
    state.gselMenus=[];
    qa('.lg-gsel').forEach(function(w){
      var sel=q('select',w); if(!sel) return;
      if(w.parentNode) w.parentNode.replaceChild(sel,w);
      sel.removeAttribute('data-lg-select');
    });
    state.openGsel=null;
  }

  /* ---------------------------------------------------------------- preview */
  function lazyPreviews(){
    qa('iframe.lg-preview-frame[data-src]').forEach(function(f){
      if(f.getAttribute('src')) return;
      if(!window.IntersectionObserver){ f.src=f.getAttribute('data-src'); return; }
      if(!state.previewObserver){
        state.previewObserver=new IntersectionObserver(function(entries){
          entries.forEach(function(en){
            if(en.isIntersecting){ en.target.src=en.target.getAttribute('data-src'); state.previewObserver.unobserve(en.target); }
          });
        },{rootMargin:'140px'});
      }
      state.previewObserver.observe(f);
    });
  }
  function previewFrame(){
    var f=document.createElement('iframe');
    f.className='lg-preview-frame'; f.setAttribute('sandbox','allow-scripts');
    f.setAttribute('title','Vista previa interactiva de Liquid Glass Pro'); f.src=PREVIEW;
    f.style.cssText='width:100%;height:100%;min-height:60vh;border:0;border-radius:18px;background:#f2efe7';
    return f;
  }
  function lgShotSrc(i){ return SHOTS[i]&&SHOTS[i][2]||SHOTS[0][2]; }
  function lgShotLabel(i){ return SHOTS[i]&&SHOTS[i][1]||''; }
  function lgPreviewRender(){
    if(!state.preview) return;
    var host=q('.lg-preview-host',state.preview); if(!host) return;
    host.innerHTML='';
    if(state.previewLive){
      var title=q('.lg-preview-title',state.preview); if(title) title.textContent='Demo interactiva · datos de demostración';
      var toggle=q('.lg-preview-toggle',state.preview); if(toggle) toggle.textContent='▦ Ver imágenes';
      host.appendChild(previewFrame());
      return;
    }
    var i=state.previewIndex||0;
    var title=q('.lg-preview-title',state.preview); if(title) title.textContent=lgShotLabel(i)+' · imagen '+(i+1)+' de '+SHOTS.length;
    var toggle=q('.lg-preview-toggle',state.preview); if(toggle) toggle.textContent='▶ Demo interactiva';
    host.innerHTML='<figure class="lg-shot-view"><img src="'+lgShotSrc(i)+'" alt="Vista previa: '+esc(lgShotLabel(i))+'" loading="lazy">'+
      '<figcaption>'+esc(lgShotLabel(i))+'</figcaption></figure>'+
      '<div class="lg-shot-nav"><button class="lg-preview-btn" onclick="lgPreviewMove(-1)">‹ Anterior</button>'+
      '<span>'+(i+1)+' / '+SHOTS.length+'</span><button class="lg-preview-btn" onclick="lgPreviewMove(1)">Siguiente ›</button></div>'+
      '<div class="lg-shot-thumbs">'+SHOTS.map(function(s,j){
        return '<button class="lg-shot-thumb'+(j===i?' on':'')+'" onclick="lgPreviewGo('+j+')" title="'+esc(s[1])+'">'+
          '<img src="'+s[2]+'" alt="'+esc(s[1])+'" loading="lazy"><span>'+esc(s[1])+'</span></button>';
      }).join('')+'</div>';
  }
  function lgOpenPreview(i){
    if(state.preview){ state.previewIndex=i||0; lgPreviewRender(); return; }
    state.previewIndex=+i||0; state.previewLive=false;
    var o=el('div','lg-preview-modal','<div class="lg-modal-card" data-lg="lg-modal-card">'+
      '<div class="lg-preview-bar" data-lg="lg-preview-bar"><span class="lg-preview-title"></span>'+
      '<button class="lg-preview-btn lg-preview-toggle" onclick="lgPreviewToggle()">▶ Demo interactiva</button>'+
      '<button class="lg-preview-btn" onclick="lgClosePreview()">✕ Cerrar (Esc)</button></div><div class="lg-preview-host"></div></div>');
    o.style.cssText='position:fixed;inset:0;z-index:5000;display:grid;place-items:center;padding:20px;background:rgba(15,29,23,.66)';
    q('.lg-modal-card',o).style.cssText='width:100%;max-width:1120px;max-height:92vh;display:flex;flex-direction:column;padding:14px;border-radius:26px;background:rgba(255,255,255,.94);border:1px solid #fff;box-shadow:0 40px 90px -30px rgba(15,28,22,.65);overflow:hidden';
    q('.lg-preview-host',o).style.cssText='flex:1;min-height:0;overflow:auto';
    o.addEventListener('click',function(e){ if(e.target===o) lgClosePreview(); });
    document.body.appendChild(o); state.preview=o;
    lgPreviewRender();
    try{ document.addEventListener('keydown',lgPreviewKey,true); window.addEventListener('message',lgPreviewMsg); }catch(e){}
  }
  function lgPreviewMove(step){ if(!state.preview||state.previewLive) return;
    state.previewIndex=((state.previewIndex||0)+step+SHOTS.length)%SHOTS.length; lgPreviewRender(); }
  function lgPreviewGo(i){ if(!state.preview) return;
    state.previewIndex=+i||0; state.previewLive=false; lgPreviewRender(); }
  function lgPreviewToggle(){ if(!state.preview) return;
    state.previewLive=!state.previewLive; lgPreviewRender(); }
  function lgPreviewKey(e){
    if(!state.preview) return;
    if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); lgClosePreview(); }
    else if(!state.previewLive&&String(e.key)==='ArrowRight'){ e.preventDefault(); lgPreviewMove(1); }
    else if(!state.previewLive&&String(e.key)==='ArrowLeft'){ e.preventDefault(); lgPreviewMove(-1); }
  }
  function lgPreviewMsg(e){ if(e&&e.data&&e.data.lg==='escape') lgClosePreview(); }
  function lgClosePreview(){
    try{ document.removeEventListener('keydown',lgPreviewKey,true); window.removeEventListener('message',lgPreviewMsg); }catch(e){}
    if(state.preview&&state.preview.parentNode) state.preview.parentNode.removeChild(state.preview);
    state.preview=null; state.previewLive=false;
  }

  /* ---------------------------------------------------------------- confirmación */
  function lgAskImplement(){
    if(state.confirm) return;
    var o=el('div','lg-confirm-overlay','<div class="lg-confirm-card" data-lg="lg-confirm-card">'+
      '<span class="eyebrow">Cambio reversible</span><h3>Implementar Liquid Glass Pro</h3>'+
      '<p>Cambiará login, PIN, navegación, vistas, selects y animaciones de '+(localMode()?'<b>este navegador</b>':'<b>todo el sistema</b>')+'. '+
      'No se tocan datos, permisos ni autenticación. Puedes revertirlo en cualquier momento. Tus datos y permisos no cambian.</p>'+
      '<div class="lg-cat-actions"><button class="lg-apply-btn" onclick="lgConfirmYes()">Sí, implementar</button>'+
      '<button class="lg-secondary-btn" onclick="lgConfirmCancel()">Cancelar</button></div></div>');
    o.style.cssText='position:fixed;inset:0;z-index:5100;display:grid;place-items:center;padding:20px;background:rgba(15,29,23,.6)';
    q('.lg-confirm-card',o).style.cssText='width:100%;max-width:480px;padding:22px;border-radius:26px;background:rgba(255,255,255,.92);border:1px solid #fff;box-shadow:0 40px 90px -30px rgba(15,28,22,.65);font-family:Inter,sans-serif';
    o.addEventListener('click',function(e){ if(e.target===o) lgConfirmCancel(); });
    document.body.appendChild(o); state.confirm=o;
    try{ document.addEventListener('keydown',lgConfirmKey,true); }catch(e){}
  }
  function lgConfirmKey(e){ if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); lgConfirmCancel(); } }
  function lgConfirmCancel(){
    try{ document.removeEventListener('keydown',lgConfirmKey,true); }catch(e){}
    if(state.confirm&&state.confirm.parentNode) state.confirm.parentNode.removeChild(state.confirm);
    state.confirm=null;
  }
  function lgConfirmYes(){ lgConfirmCancel(); lgSetTheme(true); }
  function lgAskAdmin(){ lgToast('Pide a un administrador con permiso «Administrar apariencia» que cambie el diseño desde Catálogos.'); }
  function lgDismiss(){ lgToast('Cuando quieras, vuelve aquí para implementarlo. Tus datos no cambiaron.'); }
  function lgRevert(){ lgSetTheme(false); }
  function lgCanManage(){
    if(localMode()) return true;
    try{
      if(typeof window.isDireccion==='function'&&window.isDireccion()) return true;
      if(typeof window.can==='function'&&window.can('ui.theme.manage')) return true;
    }catch(e){}
    return false;
  }

  /* ---------------------------------------------------------------- tarjeta Catálogos */
  function lgCatalogCard(){
    var on=active(), can=lgCanManage(), local=localMode();
    var badge=on?'<span class="lg-state">● Diseño nuevo activo</span>':'<span class="lg-state">Vista previa · Demo</span>';
    var actions;
    if(on) actions=can?'<button class="lg-apply-btn" onclick="lgRevert()">↩ Volver al diseño anterior</button>'
      :'<span class="lg-cat-note" style="margin:0">Diseño activo para todos. Solo un administrador puede revertirlo.</span>';
    else if(can) actions='<button class="lg-apply-btn" onclick="lgAskImplement()">Implementar diseño</button>'+
      '<button class="lg-secondary-btn" onclick="lgDismiss()">Ahora no</button>';
    else actions='<button class="lg-secondary-btn" onclick="lgAskAdmin()">Solicitar a un administrador</button>';
    var note=local?'Sin roles utilizables: el cambio se guarda por usuario en este navegador. '
      :'Preferencia global «ui_theme = liquid-glass». ';
    return '<div class="card lg-cat-card" data-lg="lg-cat-card">'+
      '<div class="lg-cat-head"><div><span class="eyebrow">Apariencia del portal</span>'+
      '<h3>Nueva visualización del portal</h3><p>Así se ve Liquid Glass Pro en el sistema: inicio de sesión con los perfiles del equipo, '+
      'bloqueo por perfil y las vistas principales con datos reales. Toca una imagen para ampliarla o abre la demo interactiva.</p></div>'+badge+'</div>'+
      '<div class="lg-preview-wrap" data-lg="lg-preview-wrap">'+
      '<div class="lg-shot-grid" data-lg="lg-shot-grid">'+SHOTS.map(function(s,i){
        return '<button class="lg-shot" onclick="lgOpenPreview('+i+')" title="'+esc(s[1])+'">'+
          '<img src="'+s[2]+'" alt="'+esc(s[1])+'" loading="lazy"><span>'+esc(s[1])+'</span></button>';
      }).join('')+'</div>'+
      '<div class="lg-preview-bar" data-lg="lg-preview-bar"><span>Capturas del portal · datos del sistema</span>'+
      '<button class="lg-preview-btn" onclick="lgOpenPreview(0)">⤢ Ver a pantalla completa</button></div></div>'+
      '<div class="lg-cat-actions">'+actions+'</div>'+
      '<p class="lg-cat-note">'+note+'Puedes revertirlo en cualquier momento. Tus datos y permisos no cambian.</p></div>';
  }

  /* ---------------------------------------------------------------- paleta Cmd/Ctrl+K */
  function cmdItems(){
    if(window.CLIENT_ONLY&&typeof window.cpCtx==='function'){
      try{
        var ctx=window.cpCtx();
        return (typeof window.cpSecs==='function'?window.cpSecs(ctx):[]).map(function(x){ return [x[0],String(x[1]).replace(/^[^\s]+\s*/,'')]; });
      }catch(e){ return []; }
    }
    var items=[['op_pendientes','Mis pendientes'],['op_agenda','Agenda'],['op_kanban','Kanban'],
      ['op_desempeno','Mi desempeño'],['cobranza','Cobranza'],['clientes','Clientes']];
    try{ if(typeof window.can==='function'&&window.can('catalogos')) items.push(['catalogos','Catálogos']); }catch(e){}
    return items;
  }
  function renderCmd(filter){
    if(!state.cmd) return;
    var list=q('.lg-cmd-list',state.cmd); if(!list) return;
    var f=String(filter||'').trim().toLowerCase();
    state.cmdItems=cmdItems().filter(function(x){ return !f||x[1].toLowerCase().indexOf(f)>=0; });
    state.cmdIdx=0;
    list.innerHTML=state.cmdItems.length?state.cmdItems.map(function(x,i){
      return '<div class="lg-cmd-item'+(i===0?' hi':'')+'" data-lg="lg-cmd-item" data-i="'+i+'">'+
        '<span>⌘</span><span>'+esc(x[1])+'</span><span class="lg-cmd-kbd">'+esc(x[0])+'</span></div>';
    }).join(''):'<div class="lg-cmd-item" data-lg="lg-cmd-item">Sin coincidencias</div>';
    qa('.lg-cmd-item[data-i]',list).forEach(function(it){
      it.addEventListener('click',function(){ runCmd(+it.getAttribute('data-i')); });
      it.addEventListener('mouseenter',function(){ setCmdHi(+it.getAttribute('data-i')); });
    });
  }
  function setCmdHi(i){
    var items=qa('.lg-cmd-item[data-i]',state.cmd); if(!items.length) return;
    state.cmdIdx=(i+items.length)%items.length;
    items.forEach(function(it,j){ it.classList.toggle('hi',j===state.cmdIdx); });
  }
  function runCmd(i){
    var it=state.cmdItems[i]; if(!it) return;
    closeCmd();
    try{
      if(window.CLIENT_ONLY&&typeof window.setCpView==='function') window.setCpView(it[0]);
      else if(typeof window.go==='function') window.go(it[0]);
    }catch(e){}
  }
  function openCmd(){
    if(state.cmd||!active()||!document.body) return;
    var o=el('div','lg-cmd-overlay','<div class="lg-cmd-card" data-lg="lg-cmd-card">'+
      '<input class="lg-cmd-input" type="search" placeholder="Ir a una vista…" aria-label="Buscar vista">'+
      '<div class="lg-cmd-list"></div></div>');
    document.body.appendChild(o); state.cmd=o;
    var input=q('.lg-cmd-input',o);
    renderCmd('');
    input.addEventListener('input',function(){ renderCmd(input.value); });
    input.addEventListener('keydown',function(e){
      if(e.key==='ArrowDown'){ e.preventDefault(); setCmdHi(state.cmdIdx+1); }
      else if(e.key==='ArrowUp'){ e.preventDefault(); setCmdHi(state.cmdIdx-1); }
      else if(e.key==='Enter'){ e.preventDefault(); runCmd(state.cmdIdx); }
      else if(e.key==='Escape'){ e.preventDefault(); closeCmd(); }
    });
    o.addEventListener('click',function(e){ if(e.target===o) closeCmd(); });
    setTimeout(function(){ try{ input.focus(); }catch(e){} },0);
  }
  function closeCmd(){ if(state.cmd&&state.cmd.parentNode) state.cmd.parentNode.removeChild(state.cmd); state.cmd=null; }

  /* ---------------------------------------------------------------- listeners globales */
  function bindGlobal(){
    if(state.bound) return; state.bound=true;
    on(document,'click',function(e){
      var navBtn=e.target&&e.target.closest&&e.target.closest('.nav button,.cp-nav2 button');
      if(navBtn) setTimeout(placeGlider,0);
      if(state.openGsel&&!(e.target&&e.target.closest&&(e.target.closest('.lg-gsel')||e.target.closest('.lg-gsel-menu')))){
        closeOpenGsel();
      }
      var key=e.target&&e.target.closest&&e.target.closest('.pin-key,.primary-emerald-btn,.lg-apply-btn,.glass-btn,.pill-opt');
      if(key&&!reduced()){
        var s=el('span','lg-ripple'); var r=key.getBoundingClientRect(); var d=Math.max(r.width,r.height);
        s.style.cssText='position:absolute;width:'+d+'px;height:'+d+'px;left:'+(e.clientX-r.left-d/2)+'px;top:'+(e.clientY-r.top-d/2)+'px';
        try{ key.appendChild(s); setTimeout(function(){ if(s.parentNode) s.parentNode.removeChild(s); },700); }catch(e2){}
      }
    },true);
    on(document,'pointermove',function(e){
      var card=e.target&&e.target.closest&&e.target.closest('.card,.cob-panel,.cob-inv,.pin-card,.liquid-glass');
      if(card){ var r=card.getBoundingClientRect();
        card.style.setProperty('--mx',(e.clientX-r.left)+'px'); card.style.setProperty('--my',(e.clientY-r.top)+'px'); }
      /* inclinación 3D de los avatares del login, como la maqueta */
      var pill=e.target&&e.target.closest&&e.target.closest('.login-pill');
      if(pill&&!reduced()&&(!e.pointerType||e.pointerType==='mouse')){
        var pr=pill.getBoundingClientRect(), px=(e.clientX-pr.left)/pr.width, py=(e.clientY-pr.top)/pr.height;
        pill.style.setProperty('--mx',(px*pr.width)+'px'); pill.style.setProperty('--my',(py*pr.height)+'px');
        pill.style.transform='perspective(700px) rotateX('+((.5-py)*16)+'deg) rotateY('+((px-.5)*16)+'deg) translateY(-5px) scale(1.1)';
      }
      var cur=q('.lg-cursor');
      if(cur&&!state.moveRaf){ state.moveRaf=window.requestAnimationFrame(function(){
        cur.style.transform='translate3d('+e.clientX+'px,'+e.clientY+'px,0)'; state.moveRaf=0; }); }
    },{passive:true});
    on(document,'pointerout',function(e){
      var pill=e.target&&e.target.closest&&e.target.closest('.login-pill');
      if(pill&&!(e.relatedTarget&&pill.contains(e.relatedTarget))) pill.style.transform='';
    },true);
    on(document,'keydown',function(e){
      if((e.metaKey||e.ctrlKey)&&String(e.key||'').toLowerCase()==='k'){ e.preventDefault(); e.stopPropagation(); openCmd(); return; }
      if(e.key==='Escape'){
        if(state.preview){ e.preventDefault(); e.stopPropagation(); lgClosePreview(); }
        else if(state.confirm){ e.preventDefault(); e.stopPropagation(); lgConfirmCancel(); }
        else if(state.cmd){ e.preventDefault(); e.stopPropagation(); closeCmd(); }
        else if(state.openGsel){ e.preventDefault(); closeOpenGsel(); }
      }
    },true);
    on(window,'resize',function(){ resizeParticles(); placeGlider(); });
    on(document,'visibilitychange',function(){
      if(document.hidden){ if(state.raf) window.cancelAnimationFrame(state.raf); state.raf=0; }
      else if(!state.raf&&state.ctx&&!reduced()) state.raf=window.requestAnimationFrame(loop);
    });
  }

  /* ---------------------------------------------------------------- ciclo de vida */
  function init(){
    if(!active()||!document.body) return;
    if(state.started){ decorate(); return; }
    state.started=true;
    injectBg(); bindGlobal(); wrapHooks(); ensureSync();
    if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',decorate,{once:true});
    else decorate();
    try{
      /* agrupa las mutaciones en un solo cuadro: menos redibujos y se siente más fluido */
      state.observer=new MutationObserver(function(){
        if(state.decorRaf) return;
        state.decorRaf=window.requestAnimationFrame(function(){ state.decorRaf=0; decorate(); });
      });
      state.observer.observe(document.body,{childList:true,subtree:true});
    }catch(e){ state.observer=null; }
  }
  function destroy(){
    if(!state.started){
      /* limpieza defensiva por si el script se recargó con nodos viejos */
      qa('.lg-gsel').forEach(function(w){ var s=q('select',w); if(s&&w.parentNode) w.parentNode.replaceChild(s,w); });
      qa('[data-lg]').forEach(function(n){ if(n.parentNode) n.parentNode.removeChild(n); });
      return;
    }
    if(state.observer){ state.observer.disconnect(); state.observer=null; }
    if(state.decorRaf){ window.cancelAnimationFrame(state.decorRaf); state.decorRaf=0; }
    if(state.syncTimer){ window.clearInterval(state.syncTimer); state.syncTimer=0; }
    if(state.raf){ window.cancelAnimationFrame(state.raf); state.raf=0; }
    if(state.moveRaf){ window.cancelAnimationFrame(state.moveRaf); state.moveRaf=0; }
    state.listeners.forEach(function(x){ try{ x[0].removeEventListener(x[1],x[2],x[3]); }catch(e){} });
    state.listeners=[]; state.bound=false;
    state.hooks.slice().reverse().forEach(function(h){ window[h.name]=h.orig; });
    state.hooks=[];
    unwrapSelects();
    closeCmd(); lgConfirmCancel(); lgClosePreview();
    if(state.splash&&state.splash.parentNode) state.splash.parentNode.removeChild(state.splash);
    state.splash=null;
    qa('[data-lg-pin]').forEach(function(c){ c.classList.remove('pin-modal'); c.removeAttribute('data-lg-pin'); });
    qa('.lg-pill').forEach(function(b){
      b.classList.remove('lg-pill');
      b.style.removeProperty('--lg-i'); b.style.removeProperty('--lg-hue'); b.removeAttribute('data-lg-hue');
    });
    qa('[data-lg]').forEach(function(n){
      if(n.classList&&n.classList.contains('lg-cat-card')) return;
      if(n.closest&&n.closest('.lg-cat-card')) return;
      if(n.parentNode) n.parentNode.removeChild(n);
    });
    state.particles=[]; state.ctx=null; state.started=false; state.pinUser=null;
  }
  function start(){
    if(state.prefLoaded) return; state.prefLoaded=true;
    lazyPreviews();
    if(active()) init();
    loadPreference();
  }

  /* ---------------------------------------------------------------- API pública */
  window.lgSkin={init:init,destroy:destroy,refresh:decorate,apply:lgSetTheme,preview:lgOpenPreview};
  window.lgCatalogCard=lgCatalogCard;
  window.lgAskImplement=lgAskImplement;
  window.lgConfirmYes=lgConfirmYes;
  window.lgConfirmCancel=lgConfirmCancel;
  window.lgAskAdmin=lgAskAdmin;
  window.lgDismiss=lgDismiss;
  window.lgRevert=lgRevert;
  window.lgToast=lgToast;
  window.lgOpenPreview=lgOpenPreview;
  window.lgClosePreview=lgClosePreview;
  window.lgPreviewMove=lgPreviewMove;
  window.lgPreviewGo=lgPreviewGo;
  window.lgPreviewToggle=lgPreviewToggle;
  window.lgCmd=openCmd;

  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',start,{once:true});
  else start();
})();
