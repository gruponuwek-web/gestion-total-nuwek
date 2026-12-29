/* Días de descanso obligatorio en México (Ley Federal del Trabajo, art. 74).
   Lo comparten Jornadas y Orden y limpieza. Devuelve el nombre del festivo, o '' si es día normal. */
function esFestivo(f){
  const [y,m,d]=String(f).split('-').map(Number), lunes=Math.ceil(d/7), esLunes=new Date(Date.UTC(y,m-1,d)).getUTCDay()===1;
  if(m===1&&d===1) return 'Año Nuevo';
  if(m===2&&esLunes&&lunes===1) return 'Día de la Constitución';
  if(m===3&&esLunes&&lunes===3) return 'Natalicio de Benito Juárez';
  if(m===5&&d===1) return 'Día del Trabajo';
  if(m===9&&d===16) return 'Independencia';
  if(m===10&&d===1&&(y-2024)%6===0) return 'Cambio de gobierno';
  if(m===11&&esLunes&&lunes===3) return 'Revolución Mexicana';
  if(m===12&&d===25) return 'Navidad';
  return '';
}
if(typeof module!=='undefined') module.exports={esFestivo};
