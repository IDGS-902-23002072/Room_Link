export function edadDesdeNacimiento(valor: string, hoy = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return null;
  const fecha = new Date(`${valor}T00:00:00Z`);
  if (Number.isNaN(fecha.getTime()) || fecha.toISOString().slice(0, 10) !== valor) return null;
  const anioActual = hoy.getFullYear();
  const mesDiaActual = hoy.getMonth() * 100 + hoy.getDate();
  const mesDiaNacimiento = fecha.getUTCMonth() * 100 + fecha.getUTCDate();
  return anioActual - fecha.getUTCFullYear() - Number(mesDiaActual < mesDiaNacimiento);
}
