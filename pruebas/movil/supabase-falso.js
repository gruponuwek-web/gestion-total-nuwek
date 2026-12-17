// Cliente de Supabase falso para las pruebas de pantallas: no se conecta a nada y nunca guarda.
(function(){
 const thenable=()=>{const p=new Proxy(function(){},{get:(_,k)=>k==='then'?(ok,ko)=>Promise.resolve({data:null,error:{message:"offline"}}).then(ok,ko):()=>p,apply:()=>p});return p;};
 const ch=()=>{const c={on:()=>c,subscribe:()=>c,unsubscribe:()=>{}};return c;};
 window.supabase={createClient:()=>({from:()=>thenable(),rpc:()=>thenable(),channel:ch,removeChannel:()=>{},storage:{from:()=>thenable()},functions:{invoke:()=>thenable()},auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})};
})();
