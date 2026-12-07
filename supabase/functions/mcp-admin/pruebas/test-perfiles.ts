// Pruebas de los perfiles del conector (tabla mcp_accesos): Super usuario, Finanzas, Recursos humanos y Project manager.
// Corre con la base falsa en modo MOCK_PERFILES=1. Con ALCANCE=todos prueba MCP_PM_ALCANCE=todos.
const B="http://localhost:8000/mcp-admin";
const TODOS=Deno.env.get("ALCANCE")==="todos";
let fails=0; const check=(c:boolean,m:string)=>{console.log((c?"OK   ":"FAIL ")+m); if(!c) fails++;};
const b64u=(b:ArrayBuffer)=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const RU="https://claude.ai/api/mcp/auth_callback";
const cli=await (await fetch(B+"/register",{method:"POST",body:JSON.stringify({redirect_uris:[RU]})})).json();
const ver="v".repeat(50); const cc=b64u(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ver)));
const q=new URLSearchParams({client_id:cli.client_id,redirect_uri:RU,response_type:"code",code_challenge:cc,code_challenge_method:"S256"});
const login=(uid:string,pin:string)=>fetch(B+"/authorize",{method:"POST",redirect:"manual",body:new URLSearchParams({...Object.fromEntries(q),uid,pin})});
async function pase(uid:string,pin:string){
  const r=await login(uid,pin); const loc=r.headers.get("location"); await r.text(); if(!loc) return "";
  const code=new URL(loc).searchParams.get("code")!;
  const t=await (await fetch(B+"/token",{method:"POST",body:new URLSearchParams({grant_type:"authorization_code",code,redirect_uri:RU,code_verifier:ver})})).json();
  return t.access_token||"";
}
const call=async(tok:string,method:string,params:any={})=>(await fetch(B,{method:"POST",headers:{Authorization:"Bearer "+tok,"Content-Type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})})).json();
const nombres=async(tok:string)=>(await call(tok,"tools/list")).result.tools.map((t:any)=>t.name).sort().join(",");
const tool=async(tok:string,name:string,args:any={})=>{const x:any=await call(tok,"tools/call",{name,arguments:args}); const t=x.result.content[0].text; return {err:!!x.result.isError,txt:t,o:x.result.isError?null:JSON.parse(t)};};

if(!TODOS){
  const h=await (await fetch(B+"/authorize?"+q)).text();
  check(["Carlos","Fernanda","Michell","Rocío","Marta","Paula"].every((n)=>h.includes(n))&&!h.includes("Gerardo")&&!h.includes("Pablo")&&!h.includes("Xavier"),"la página lista solo a quien tiene perfil o palomitas");
  let r=await login("u_ger","222222"); let t=await r.text(); check(t.includes("no tiene perfil"),"«ninguno» en mcp_accesos le quita el acceso a Gerencia");
  r=await login("u_pm2","666666"); t=await r.text(); check(t.includes("no tiene perfil"),"un PM sin fila en mcp_accesos no entra");
  r=await login("u_nad","999999"); t=await r.text(); check(t.includes("no tiene perfil"),"con todas las palomitas quitadas no entra (aunque la fila diga «pm»)");
  // Dirección: siempre Super usuario aunque tenga otra fila
  const dir=await pase("u_dir","123456");
  check((await nombres(dir)).split(",").length===14,"Dirección ve las 14 herramientas aunque su fila diga «rh»");
  // Finanzas
  const fin=await pase("u_fin","444444");
  check(await nombres(fin)==="buscar_clientes,buscar_proyectos,finanzas_cliente,finanzas_resumen,ver_cliente","Finanzas (fila sin palomitas) ve clientes, proyectos y finanzas");
  const x0=await tool(fin,"finanzas_resumen"); check(!x0.err&&x0.o.totales.vencido===5000&&x0.o.clientes_con_mas_vencido[0].cliente==="Hulux","finanzas_resumen: totales y clientes con vencido");
  let x=await tool(fin,"finanzas_cliente"); check(!x.err&&x.o.clientes[0].vencido===5000,"Finanzas consulta pagos");
  x=await tool(fin,"buscar_proyectos"); check(x.o.total===2,"Finanzas ve todos los proyectos");
  x=await tool(fin,"panorama_hoy"); check(x.err&&x.txt.includes("no incluye"),"Finanzas no puede usar panorama_hoy aunque la pida directo");
  x=await tool(fin,"ver_tarea",{tarea:"t1"}); check(x.err,"Finanzas no puede ver tareas");
  // Recursos humanos
  const rh=await pase("u_rh","555555");
  check(await nombres(rh)==="carga_de_trabajo,equipo_rh,tiempos_por_persona","RH ve equipo, carga de trabajo y tiempos");
  x=await tool(rh,"equipo_rh"); check(!x.err&&x.o.personas.some((p:any)=>p.persona==="Michell"&&p.pm_de_proyectos_activos===1)&&!x.txt.includes("SECRETO")&&!x.txt.includes("99999")&&!x.txt.includes("123456"),"equipo_rh: directorio sin datos sensibles");
  x=await tool(rh,"tiempos_por_persona");
  const mic=x.o.personas.find((p:any)=>p.persona==="Michell");
  check(mic.minutos_agendados===90&&mic.minutos_registrados===95&&mic.hechas===1,"tiempos: agendado y registrado por persona");
  x=await tool(rh,"tiempos_por_persona",{persona:"mich"}); check(x.o.detalle.total===2&&x.o.personas.length===1,"tiempos con detalle de una persona");
  x=await tool(rh,"finanzas_cliente"); check(x.err,"RH no ve finanzas");
  // Palomitas sueltas de dos áreas: solo lo marcado
  const mix=await pase("u_mix","777777");
  check(await nombres(mix)==="finanzas_cliente,finanzas_resumen,tiempos_por_persona","palomitas: módulo de finanzas + tiempos de RH, nada más");
  x=await tool(mix,"buscar_clientes"); check(x.err&&x.txt.includes("Catálogos"),"palomita desmarcada (Información de clientes) no deja consultar");
  x=await tool(mix,"tiempos_por_persona"); check(!x.err&&x.o.personas.length>0,"tiempos con palomita de RH ve a todo el equipo");
  const ini2=await call(mix,"initialize",{protocolVersion:"2025-06-18"});
  check(ini2.result.instructions.includes("Finanzas + Recursos humanos"),"Claude sabe qué áreas tiene");
  // Project manager con solo Frentes y Tareas: sin etapas, sin subtareas ni subsubtareas
  const pf=await pase("u_pm3","888888");
  check(await nombres(pf)==="buscar_proyectos,buscar_tareas,panorama_hoy,ver_proyecto,ver_tarea","PM con frentes y tareas: sin agenda ni citas");
  x=await tool(pf,"ver_proyecto",{proyecto:"pr1"});
  const t1=x.o.frentes?.[0]?.tareas?.[0];
  check(!x.err&&!x.o.etapas&&x.o.frentes[0].frente==="Diseño"&&t1&&t1.etapa===undefined&&t1.subtareas===undefined,"ver_proyecto respeta palomitas: sin etapas ni subtareas");
  x=await tool(pf,"ver_tarea",{tarea:"t1"}); check(!x.err&&x.o.subtareas===undefined,"ver_tarea sin palomita de subtareas no las muestra");
  x=await tool(pf,"panorama_hoy"); check(!x.err&&x.o.actividades_hoy===undefined,"panorama_hoy sin actividades si no tiene subtareas");
  x=await tool(pf,"buscar_proyectos"); check(x.o.total===1,"PM por palomitas también solo ve sus proyectos");
}
// Project manager
const pm=await pase("u_mic","333333");
check(await nombres(pm)==="agenda,buscar_proyectos,buscar_tareas,estado_citas,panorama_hoy,ver_proyecto,ver_tarea","PM ve el módulo de gestión");
const ini=await call(pm,"initialize",{protocolVersion:"2025-06-18"});
check(ini.result.instructions.includes("Project manager"),"Claude sabe el perfil de quien pregunta");
let x=await tool(pm,"buscar_proyectos");
if(TODOS){
  check(x.o.total===2,"con MCP_PM_ALCANCE=todos el PM ve todos los proyectos");
  x=await tool(pm,"ver_tarea",{tarea:"t3"}); check(!x.err,"con «todos» ve tareas de otros proyectos");
} else {
  check(x.o.total===1&&x.o.items[0].proyecto==="Marca","el PM solo ve sus proyectos");
  x=await tool(pm,"ver_proyecto",{proyecto:"Ventas"}); check(x.err&&x.txt.includes("tus proyectos"),"el PM no ve proyectos ajenos");
  x=await tool(pm,"ver_tarea",{tarea:"t3"}); check(x.err,"el PM no ve tareas de proyectos ajenos");
  x=await tool(pm,"buscar_tareas",{estado:"todas"}); check(x.o.total===2,"buscar_tareas solo trae tareas de sus proyectos");
  x=await tool(pm,"ver_proyecto",{proyecto:"pr1"});
  const f=x.o.frentes[0], t1=f.tareas[0];
  check(x.o.etapas[0].actual&&f.frente==="Diseño"&&t1.etapa==="Arranque","ver_proyecto: etapas, frente y etapa de la tarea");
  check(t1.subtareas.length===2&&t1.subtareas[0].subsubtareas[0].actividad==="Revisión","ver_proyecto: subtareas con subsubtareas");
  x=await tool(pm,"buscar_clientes"); check(x.err,"el PM no tiene buscar_clientes");
  // Ahorro de tokens: resumen y respuestas sin sangrías ni campos vacíos
  x=await tool(pm,"ver_proyecto",{proyecto:"pr1",resumen:true}); check(!x.err&&x.o.frentes[0].tareas===1&&!x.txt.includes("subtareas"),"ver_proyecto con resumen: solo conteos");
  x=await tool(pm,"agenda",{resumen:true,desde:"2000-01-01",hasta:"2100-01-01"}); check(!x.err&&x.o.total>=1&&x.o.por_persona&&!x.o.items,"agenda con resumen: conteos por día y persona");
  x=await tool(pm,"buscar_tareas",{estado:"todas"}); check(!x.txt.includes(String.fromCharCode(10))&&!x.txt.includes(":null")&&!x.txt.includes(':""'),"respuestas compactas, sin vacíos");
}
console.log(fails?`\n${fails} FALLARON`:"\nTodo bien (perfiles"+(TODOS?", alcance todos)":")")); Deno.exit(fails?1:0);
