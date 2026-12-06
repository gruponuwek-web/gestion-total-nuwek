// Pruebas de punta a punta: inicio de sesión, permisos por puesto, las 14 herramientas y que no salgan datos sensibles.
const B="http://localhost:8000/mcp-admin";
let fails=0; const check=(c:boolean,m:string)=>{console.log((c?"OK   ":"FAIL ")+m); if(!c) fails++;};
const b64u=(b:ArrayBuffer)=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
// 1. sin pase
let r=await fetch(B,{method:"POST",body:JSON.stringify({jsonrpc:"2.0",id:1,method:"initialize"})});
check(r.status===401 && (r.headers.get("www-authenticate")||"").includes("resource_metadata"),"sin pase → 401 con resource_metadata"); await r.text();
r=await fetch(B+"/.well-known/oauth-protected-resource"); const prm=await r.json(); check(prm.authorization_servers[0]===B,"metadatos del recurso");
r=await fetch(B+"/.well-known/openid-configuration"); const as=await r.json(); check(as.token_endpoint===B+"/token","metadatos del servidor");
// 2. registro
r=await fetch(B+"/register",{method:"POST",body:JSON.stringify({redirect_uris:["https://evil.com/cb"]})}); check(r.status===400,"registro con dirección ajena se rechaza"); await r.text();
const RU="https://claude.ai/api/mcp/auth_callback";
r=await fetch(B+"/register",{method:"POST",body:JSON.stringify({redirect_uris:[RU],client_name:"Claude"})}); const cli=await r.json(); check(r.status===201&&!!cli.client_id,"registro de Claude");
const ver="verificador-secreto-123456789012345678901234567890"; const cc=b64u(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ver)));
const q=new URLSearchParams({client_id:cli.client_id,redirect_uri:RU,response_type:"code",code_challenge:cc,code_challenge_method:"S256",state:"st1"});
r=await fetch(B+"/authorize?"+q); let h=await r.text(); check(h.includes("Carlos")&&h.includes("Gerardo")&&!h.includes("Michell"),"formulario solo lista Dirección y Gerencia");
const login=async(uid:string,pin:string)=>fetch(B+"/authorize",{method:"POST",redirect:"manual",body:new URLSearchParams({...Object.fromEntries(q),uid,pin})});
r=await login("u_mic","333333"); h=await r.text(); check(r.status===200&&h.includes("no tiene perfil"),"PM con código correcto no entra");
r=await login("u_dir","000000"); h=await r.text(); check(h.includes("incorrecto"),"código equivocado no entra");
r=await login("u_dir","123456"); const loc=r.headers.get("location")||""; check(r.status===302&&loc.startsWith(RU)&&loc.includes("state=st1"),"Dirección entra y regresa a Claude"); await r.text();
const code=new URL(loc).searchParams.get("code")!;
r=await fetch(B+"/token",{method:"POST",body:new URLSearchParams({grant_type:"authorization_code",code,redirect_uri:RU,client_id:cli.client_id,code_verifier:"otro"})}); check(r.status===400,"PKCE equivocado se rechaza"); await r.text();
r=await fetch(B+"/token",{method:"POST",body:new URLSearchParams({grant_type:"authorization_code",code,redirect_uri:RU,client_id:cli.client_id,code_verifier:ver})}); const tk=await r.json(); check(!!tk.access_token&&!!tk.refresh_token,"se entrega el pase");
r=await fetch(B+"/token",{method:"POST",body:new URLSearchParams({grant_type:"refresh_token",refresh_token:tk.refresh_token})}); const tk2=await r.json(); check(!!tk2.access_token,"renovar pase");
r=await fetch(B+"/token",{method:"POST",body:new URLSearchParams({grant_type:"refresh_token",refresh_token:tk.access_token})}); check(r.status===400,"un pase de acceso no sirve para renovar"); await r.text();
const call=async(method:string,params:any={},tok=tk.access_token)=>{const x=await fetch(B,{method:"POST",headers:{Authorization:"Bearer "+tok,"Content-Type":"application/json",Accept:"application/json, text/event-stream"},body:JSON.stringify({jsonrpc:"2.0",id:7,method,params})}); return x.status===200?x.json():{status:x.status};};
let j:any=await call("initialize",{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"t",version:"1"}}); check(j.result?.protocolVersion==="2025-06-18","initialize");
r=await fetch(B,{method:"POST",headers:{Authorization:"Bearer "+tk.access_token},body:JSON.stringify({jsonrpc:"2.0",method:"notifications/initialized"})}); check(r.status===202,"notificación → 202"); await r.text();
j=await call("tools/list"); console.log("     herramientas:",j.result.tools.map((t:any)=>t.name).join(", ")); check(j.result.tools.length===14,"14 herramientas");
const tool=async(name:string,args:any={},tok?:string)=>{const x:any=await call("tools/call",{name,arguments:args},tok); if(x.status) return x; const t=x.result.content[0].text; return {err:x.result.isError,txt:t,o:x.result.isError?null:JSON.parse(t)};};
let t=await tool("panorama_hoy"); check(t.o.totales.vencidas===1&&t.o.actividades_hoy.total===1,"panorama_hoy");
t=await tool("buscar_tareas",{persona:"mich"}); check(t.o.total===1&&t.o.items[0].responsable==="Michell","buscar_tareas por persona");
t=await tool("buscar_tareas",{estado:"terminadas"}); check(t.o.total===1,"buscar_tareas terminadas");
t=await tool("buscar_tareas",{persona:"nadie"}); check(t.err&&t.txt.includes("No encontré"),"persona inexistente avisa");
t=await tool("ver_tarea",{tarea:"t1"}); check(t.o.subtareas.length===2&&t.o.comentarios_recientes[0].quien==="Gerardo"&&t.o.historial_reciente[0].cambio==="Cambió fecha","ver_tarea");
t=await tool("agenda",{}); check(t.o.total===2,"agenda 7 días");
t=await tool("agenda",{solo_citas:true}); check(t.o.total===1&&t.o.items[0].invitados_cliente[0]==="Ana","agenda solo citas");
t=await tool("carga_de_trabajo"); check(t.o.personas.length===3,"carga_de_trabajo");
t=await tool("buscar_clientes"); check(t.o.items[0].tareas_vencidas===1,"buscar_clientes");
t=await tool("ver_cliente",{cliente:"hulux"}); check(t.o.contactos[0].correo==="ana@h.com"&&!JSON.stringify(t.o).includes('"55"'),"ver_cliente sin teléfonos");
t=await tool("estado_citas"); check(t.o.resumen.confirmadas===1&&t.o.items[0].invitacion_enviada,"estado_citas");
t=await tool("finanzas_cliente"); check(t.o.clientes[0].vencido===5000&&t.o.clientes[0].pagado===3000,"finanzas para Dirección");
const all=JSON.stringify(await tool("carga_de_trabajo"))+JSON.stringify(await tool("panorama_hoy"));
check(!all.includes("123456")&&!all.includes("SECRETO")&&!all.includes("99999"),"nunca salen códigos, RFC ni sueldos");
// Gerencia: entra pero sin finanzas
r=await login("u_ger","222222"); const c2=new URL(r.headers.get("location")!).searchParams.get("code")!; await r.text();
const g=await (await fetch(B+"/token",{method:"POST",body:new URLSearchParams({grant_type:"authorization_code",code:c2,redirect_uri:RU,code_verifier:ver})})).json();
t=await tool("finanzas_cliente",{},g.access_token); check(t.err&&t.txt.includes("Finanzas"),"Gerencia no ve finanzas");
t=await tool("panorama_hoy",{},g.access_token); check(!t.err,"Gerencia sí consulta");
// pase alterado
j=await call("tools/list",{},tk.access_token.slice(0,-2)+"xx"); check(j.status===401,"pase alterado → 401");
// bloqueo tras 5 fallos
for(let i=0;i<5;i++){ const x=await login("u_ger","999999"); await x.text(); }
r=await login("u_ger","222222"); h=await r.text(); check(h.includes("Demasiados intentos"),"bloqueo tras 5 intentos");
console.log(fails?`\n${fails} FALLARON`:"\nTodo bien"); Deno.exit(fails?1:0);
