// Pruebas de MCP_PERSONAS: dar acceso a una persona concreta sin cambiar su puesto (aquí, Michell, que es PM).
const B="http://localhost:8000/mcp-admin";
let fails=0; const check=(c:boolean,m:string)=>{console.log((c?"OK   ":"FAIL ")+m); if(!c) fails++;};
const b64u=(b:ArrayBuffer)=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const RU="https://claude.ai/api/mcp/auth_callback";
const cli=await (await fetch(B+"/register",{method:"POST",body:JSON.stringify({redirect_uris:[RU]})})).json();
const cc=b64u(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("v".repeat(50))));
const q=new URLSearchParams({client_id:cli.client_id,redirect_uri:RU,response_type:"code",code_challenge:cc,code_challenge_method:"S256"});
const h=await (await fetch(B+"/authorize?"+q)).text();
check(h.includes("Michell")&&h.includes("Carlos"),"la persona agregada aparece en la lista junto a Dirección y Gerencia");
const login=(uid:string,pin:string)=>fetch(B+"/authorize",{method:"POST",redirect:"manual",body:new URLSearchParams({...Object.fromEntries(q),uid,pin})});
let r=await login("u_mic","333333"); await r.text(); check(r.status===302,"Michell (PM) entra por estar en MCP_PERSONAS");
r=await login("u_mic","000000"); const t=await r.text(); check(t.includes("incorrecto"),"con código equivocado sigue sin entrar");
console.log(fails?`\n${fails} FALLARON`:"\nTodo bien (personas extra)"); Deno.exit(fails?1:0);
