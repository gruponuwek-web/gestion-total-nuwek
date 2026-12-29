const test=require('node:test'), assert=require('node:assert'), fs=require('node:fs');
const lee=f=>fs.readFileSync(__dirname+'/../'+f,'utf8');
const regla=(css,ini)=>css.split('\n').map(l=>l.trim()).find(l=>l.startsWith(ini))||'';

test('los avisos del portal salen en el centro de la pantalla',()=>{
  const css=lee('css/estilos.css');
  for(const sel of ['#aviso-root{','.mn-prompt{','.copy-toast{']){
    const r=regla(css,sel); assert.ok(r.includes('left:50%')&&r.includes('top:50%'),sel);
  }
  assert.ok(regla(css,'body.mv-on>*:not(').includes(':not(#aviso-root)'));
});
test('ningún aviso se cuelga ya de la esquina',()=>{
  for(const f of ['js/gestion/app.js','js/gestion/cobranza.js']) assert.ok(!/notifRoot\(\)\.appendChild/.test(lee(f)),f);
});
