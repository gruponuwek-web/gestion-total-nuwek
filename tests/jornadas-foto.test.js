const test=require('node:test'), assert=require('node:assert'), fs=require('fs'), path=require('path');
const src=fs.readFileSync(path.join(__dirname,'../registro-jornada/index.html'),'utf8');
const form=src.slice(src.indexOf('function justifForm('), src.indexOf('function justifForm(')+4000);

test('la foto de la incidencia solo se toma con la cámara: no hay forma de elegir del carrete',()=>{
  assert.doesNotMatch(form.split('\n}')[0],/accept="image/);
  assert.match(form,/rjCamara\(/);
  assert.match(src,/getUserMedia/);
  assert.match(src,/function closeModal\(instant\)\{rjCamStop\(\);/);
});
