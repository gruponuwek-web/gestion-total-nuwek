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
