export function errorCorreo(valor: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor.trim()) ? '' : 'Escribe un correo válido, por ejemplo nombre@correo.com.';
}

export function errorClaveNueva(valor: string) {
  return valor.length >= 8 ? '' : 'Usa al menos 8 caracteres.';
}
