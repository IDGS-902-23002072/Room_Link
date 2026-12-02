import type { AndroidSymbol } from 'expo-symbols';

/**
 * Catálogo de módulos del menú lateral móvil (equivalente al sidebar de web/).
 * Es puro: no importa React Native, para poder probarlo con vitest.
 * Agregar un módulo = agregar una entrada aquí.
 */
export type RutaModulo =
  | '/explorar' | '/buscar-roomies' | '/encuesta'
  | '/anuncios' | '/solicitudes' | '/conexiones' | '/mis-roomies' | '/acuerdos' | '/galeria-fotos'
  | '/compatibilidad-detalle' | '/perfil' | '/chats' | '/notificaciones' | '/cuenta'
  | '/moderacion' | '/analytics' | '/sanciones';

export interface ModuloMenu {
  ruta: RutaModulo;
  etiqueta: string;
  icono: AndroidSymbol;
}

export interface SeccionMenu {
  titulo: string;
  modulos: readonly ModuloMenu[];
}

export const ACCESOS_RAPIDOS: readonly ModuloMenu[] = [
  { ruta: '/perfil', etiqueta: 'Mi perfil', icono: 'person' },
  { ruta: '/chats', etiqueta: 'Mensajes', icono: 'chat' },
  { ruta: '/notificaciones', etiqueta: 'Avisos', icono: 'notifications' },
  { ruta: '/encuesta', etiqueta: 'Mi test', icono: 'quiz' },
  { ruta: '/conexiones', etiqueta: 'Conexiones', icono: 'person_add' },
  { ruta: '/cuenta', etiqueta: 'Ajustes', icono: 'settings' },
];

const DESCUBRIR: SeccionMenu = {
  titulo: 'Descubrir',
  modulos: [
    { ruta: '/explorar', etiqueta: 'Encuentra tu habitación', icono: 'home' },
    { ruta: '/compatibilidad-detalle', etiqueta: 'Afinidad y perfiles guardados', icono: 'favorite' },
    { ruta: '/buscar-roomies', etiqueta: 'Buscar roomies', icono: 'person_search' },
  ],
};

const MI_ESPACIO: SeccionMenu = {
  titulo: 'Mi espacio',
  modulos: [
    { ruta: '/anuncios', etiqueta: 'Mis anuncios', icono: 'holiday_village' },
    { ruta: '/solicitudes', etiqueta: 'Solicitudes', icono: 'groups' },
    { ruta: '/mis-roomies', etiqueta: 'Mis roomies', icono: 'diversity_3' },
    { ruta: '/acuerdos', etiqueta: 'Acuerdos', icono: 'handshake' },
    { ruta: '/galeria-fotos', etiqueta: 'Galería y verificación', icono: 'photo_library' },
  ],
};

const ADMINISTRACION: SeccionMenu = {
  titulo: 'Administración',
  modulos: [
    { ruta: '/moderacion', etiqueta: 'Moderación', icono: 'shield' },
    { ruta: '/analytics', etiqueta: 'Dashboard', icono: 'monitoring' },
    { ruta: '/sanciones', etiqueta: 'Sanciones', icono: 'gavel' },
  ],
};

/** Secciones visibles para los roles dados; Administración solo para admin. */
export function seccionesMenu(roles: readonly string[] | undefined): SeccionMenu[] {
  const secciones = [DESCUBRIR, MI_ESPACIO];
  if (roles?.includes('admin')) secciones.push(ADMINISTRACION);
  return secciones;
}

/** Ruta activa del menú para el pathname actual (`/explorar`, `/(pestanas)/explorar`…). */
export function esRutaActiva(pathname: string, ruta: RutaModulo): boolean {
  const limpio = pathname.replace(/\/\([^)]+\)/g, '') || '/';
  return limpio === ruta || limpio.startsWith(`${ruta}/`);
}
