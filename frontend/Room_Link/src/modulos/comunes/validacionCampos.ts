export function tieneCaracteresDeControl(valor: string, multilinea: boolean) {
  return /\p{Cc}/u.test(multilinea ? valor.replace(/[\r\n\t]/gu, '') : valor);
}

export function esTextoPermitido(valor: string, multilinea = false) {
  return !tieneCaracteresDeControl(valor, multilinea);
}

export function esEntradaTelefono(valor: string) {
  return valor === '' || /^[+\d][\d\s().-]{0,29}$/u.test(valor);
}

export function esTelefonoValido(valor: string) {
  return /^[+\d][\d\s().-]{5,29}$/u.test(valor);
}

export function normalizarTelefonoGuardado(valor: string) {
  return valor.trim();
}
