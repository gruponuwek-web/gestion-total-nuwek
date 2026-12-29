const test=require('node:test'), assert=require('node:assert');
const {chDeArya,chUnread}=require('../js/gestion/chat-core.js');

const m=(id,de,para,ts,x)=>Object.assign({id,de,para,ts,texto:id},x);
const msgs=[m('b','arya','ana','2027-01-04T11:00:00Z'),m('a','arya','ana','2027-01-04T09:00:00Z'),m('otra','arya','beto','2027-01-04T09:00:00Z'),
  m('humano','beto','ana','2027-01-04T09:00:00Z'),m('borrado','arya','ana','2027-01-04T10:00:00Z',{eliminado:true})];

test('cada quien ve solo lo que Arya le mandó, en orden',()=>{
  assert.deepStrictEqual(chDeArya(msgs,'ana').map(x=>x.id),['a','b']);
});
test('cuenta como sin leer hasta que se abre',()=>{ assert.equal(chUnread(chDeArya(msgs,'ana'),'ana'),2); });
