// Base de Supabase FALSA con datos de ejemplo para las pruebas (escucha en el puerto 8001).
// Supabase REST falso con datos de ejemplo
const today = new Intl.DateTimeFormat("en-CA",{timeZone:"America/Mexico_City"}).format(new Date());
const add=(n:number)=>new Date(Date.parse(today+"T12:00:00Z")+n*864e5).toISOString().slice(0,10);
const db:any = {
 personal:[
  {id:"u_dir",name:"Carlos",perm:"gerencia",password:"123456",active:true,role_puesto:"Director",team:"Dirección",email_work:"c@x.com",rfc:"SECRETO",salary_monthly:99999},
  {id:"u_ger",name:"Gerardo",perm:"gerente",password:"222222",active:true,team:"Consulting"},
  {id:"u_mic",name:"Michell",perm:"pm",password:"333333",active:true,team:"Marketing"},
 ],
 perfiles:[],
 clientes:[{id:"c1",name:"Hulux",activo:true,contactos:[{id:"p1",name:"Ana",email:"ana@h.com",role:"CEO",phone:"55"}],general_responsible_id:"u_ger"}],
 proyectos:[{id:"pr1",name:"Marca",cliente_id:"c1",status:"active",pm_ids:["u_mic"]}],
 tareas:[
  {id:"t1",proyecto_id:"pr1",name:"Logo",status:"to-do",due_date:add(-2),responsible_id:"u_mic",urgente:true,subtasks:[
    {id:"s1",name:"Junta con Ana",personId:"u_mic",date:add(0),time:"10:00",durMin:60,invitados:["p1"],team:["u_ger"],done:false,sesion:{respuestas:[{estado:"confirmado",ts:"x"}],correos:[{tipo:"invitacion",ts:"y"}]}},
    {id:"s2",name:"Bocetos",personId:"u_ger",date:add(3),done:false}]},
  {id:"t2",proyecto_id:"pr1",name:"Web",status:"done",due_date:add(-10),responsible_id:"u_ger",subtasks:[]},
 ],
 comentarios:[{tarea_id:"t1",user_id:"u_ger",text:"Ya mero",ts:"2026-11-01"}],
 log:[{tarea_id:"t1",user_id:"u_mic",action:"Cambió fecha",ts:"2026-11-02"}],
 pagos:[{id:"g1",proyecto_id:"pr1",amount:5000,due_date:add(-5),paid:false},{id:"g2",proyecto_id:"pr1",amount:3000,due_date:add(-20),paid:true}],
 mcp_bitacora:[],
};
// Datos extra para las pruebas de perfiles (MOCK_PERFILES=1): personas con perfil en mcp_accesos, otro proyecto,
// frentes, etapas y una subsubtarea con tiempo registrado.
if(Deno.env.get("MOCK_PERFILES")==="1"){
 db.personal.push(
  {id:"u_fin",name:"Fernanda",perm:"colab",password:"444444",active:true,team:"Finanzas"},
  {id:"u_rh",name:"Rocío",perm:"colab",password:"555555",active:true,team:"RH"},
  {id:"u_pm2",name:"Pablo",perm:"pm",password:"666666",active:true,team:"Consulting"},
  {id:"u_mix",name:"Marta",perm:"colab",password:"777777",active:true,team:"Administración"},
  {id:"u_pm3",name:"Paula",perm:"pm",password:"888888",active:true,team:"Marketing"},
  {id:"u_nad",name:"Xavier",perm:"colab",password:"999999",active:true,team:"Marketing"});
 db.mcp_accesos=[
  {user_id:"u_fin",perfil:"Finanzas"},{user_id:"u_rh",perfil:"Recursos Humanos"},{user_id:"u_mic",perfil:"Project Manager"},
  {user_id:"u_ger",perfil:"ninguno"},{user_id:"u_dir",perfil:"rh"},
  // Palomitas guardadas desde el portal (Catálogos → 🤖 MCP): mandan las acciones, no el perfil
  {user_id:"u_mix",perfil:"finanzas",acciones:{fin_modulo:true,fin_clientes:false,rh_tiempos:true}},
  {user_id:"u_pm3",perfil:"pm",acciones:{pm_frentes:true,pm_tareas:true}},
  {user_id:"u_nad",perfil:"pm",acciones:{pm_tareas:false,super_usuario:false}}];
 db.clientes.push({id:"c2",name:"Otro Cliente",activo:true,contactos:[]});
 db.proyectos[0].pm_ids.push("u_pm3");
 db.proyectos.push({id:"pr2",name:"Ventas",cliente_id:"c2",status:"active",pm_ids:["u_pm2"]});
 db.tareas.push({id:"t3",proyecto_id:"pr2",name:"Prospectos",status:"to-do",due_date:add(5),responsible_id:"u_pm2",subtasks:[]});
 db.tareas[0].frente_id="f1";
 db.tareas[0].subtasks[0].timeSpent=50;
 db.tareas[0].subtasks.push({id:"s3",name:"Revisión",parentId:"s1",personId:"u_mic",date:add(-1),durMin:30,timeSpent:45,done:true});
 db.frentes=[{id:"f1",proyecto_id:"pr1",name:"Diseño",ord:1}];
 db.etapas=[{id:"e1",proyecto_id:"pr1",name:"Arranque",start_date:add(-30),end_date:add(30),ord:1}];
}
Deno.serve({port:8001},async req=>{
 const u=new URL(req.url); const tabla=u.pathname.replace("/rest/v1/","");
 if(req.headers.get("apikey")!=="SRV") return new Response("bad key",{status:401});
 if(req.method==="POST"){ const b=await req.json(); db[tabla].push({...b,ts:new Date().toISOString()}); return new Response(null,{status:201}); }
 let rows=[...(db[tabla]||[])];
 for(const [k,v] of u.searchParams){ if(["select","order","limit"].includes(k)) continue;
   const [op,...rest]=v.split("."); const val=rest.join(".");
   rows=rows.filter(r=> op==="eq"? String(r[k])===val : op==="neq"? String(r[k])!==val : op==="gte"? String(r[k])>=val : true); }
 const sel=u.searchParams.get("select"); if(sel&&sel!=="*") rows=rows.map(r=>Object.fromEntries(sel.split(",").map(c=>[c,r[c]])));
 return Response.json(rows);
});
