import { router, usePathname, type Href } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cerrarSesion } from '@/auth/api-auth';
import { useSesion } from '@/auth/SesionContext';
import { MarcaRoomLink } from '@/components/MarcaRoomLink';
import { color } from '@/constants/roomlink';

import { ACCESOS_RAPIDOS, esRutaActiva, seccionesMenu, type ModuloMenu } from './modulos';

const DURACION = 220;

/**
 * Panel lateral con todos los módulos (equivalente móvil del sidebar de web/).
 * Modal propio de React Native: sin dependencias nativas extra.
 */
export function MenuModulos({ visible, alCerrar }: { visible: boolean; alCerrar: () => void }) {
  const { sesion } = useSesion();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const ancho = Math.min(width * 0.86, 340);
  const [progreso] = useState(() => new Animated.Value(0));
  const [montado, setMontado] = useState(visible);
  const [saliendo, setSaliendo] = useState(false);

  // Monta el Modal en cuanto se pide abrir; se desmonta al terminar la animación de cierre.
  if (visible && !montado) setMontado(true);

  useEffect(() => {
    Animated.timing(progreso, {
      toValue: visible ? 1 : 0,
      duration: DURACION,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !visible) setMontado(false);
    });
  }, [visible, progreso]);

  function ir(ruta: Href) {
    alCerrar();
    router.navigate(ruta);
  }

  async function salir() {
    setSaliendo(true);
    try {
      await cerrarSesion();
    } finally {
      setSaliendo(false);
      alCerrar();
    }
  }

  const traslado = progreso.interpolate({ inputRange: [0, 1], outputRange: [-ancho, 0] });

  return (
    <Modal
      animationType="none"
      navigationBarTranslucent
      onRequestClose={alCerrar}
      statusBarTranslucent
      transparent
      visible={montado}>
      <Animated.View style={[StyleSheet.absoluteFill, estilos.fondo, { opacity: progreso }]}>
        <Pressable
          accessibilityLabel="Cerrar menú"
          accessibilityRole="button"
          onPress={alCerrar}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        style={[estilos.panel, { width: ancho, paddingTop: insets.top, paddingBottom: insets.bottom, transform: [{ translateX: traslado }] }]}>
        <View style={estilos.cabecera}>
          <View style={estilos.marca}>
            <MarcaRoomLink />
          </View>
          <BotonIcono etiqueta="Cerrar menú" icono="close" alPulsar={alCerrar} />
        </View>

        <ScrollView contentContainerStyle={estilos.contenido}>
          <View accessibilityLabel="Accesos rápidos" style={estilos.rapidos}>
            {ACCESOS_RAPIDOS.map((modulo) => (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: esRutaActiva(pathname, modulo.ruta) }}
                key={modulo.ruta}
                onPress={() => ir(modulo.ruta)}
                style={({ pressed }) => [
                  estilos.rapido,
                  esRutaActiva(pathname, modulo.ruta) && estilos.activo,
                  pressed && estilos.presionado,
                ]}>
                <SymbolView name={{ android: modulo.icono, web: modulo.icono, ios: 'circle' }} size={22} tintColor={color.accion} />
                <Text numberOfLines={1} style={estilos.textoRapido}>{modulo.etiqueta}</Text>
              </Pressable>
            ))}
          </View>

          {seccionesMenu(sesion?.usuario.roles).map((seccion) => (
            <View key={seccion.titulo} style={estilos.seccion}>
              <Text accessibilityRole="header" style={estilos.tituloSeccion}>{seccion.titulo.toUpperCase()}</Text>
              {seccion.modulos.map((modulo) => (
                <FilaModulo
                  activo={esRutaActiva(pathname, modulo.ruta)}
                  alPulsar={() => ir(modulo.ruta)}
                  key={modulo.ruta}
                  modulo={modulo}
                />
              ))}
            </View>
          ))}
        </ScrollView>

        <View style={estilos.pie}>
          <Text numberOfLines={1} ellipsizeMode="middle" style={estilos.correo}>{sesion?.usuario.email}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ busy: saliendo, disabled: saliendo }}
            disabled={saliendo}
            onPress={() => void salir()}
            style={({ pressed }) => [estilos.salir, (pressed || saliendo) && estilos.presionado]}>
            <SymbolView name={{ android: 'logout', web: 'logout', ios: 'rectangle.portrait.and.arrow.right' }} size={20} tintColor={color.rosaTexto} />
            <Text style={estilos.textoSalir}>Cerrar sesión</Text>
          </Pressable>
        </View>
      </Animated.View>
    </Modal>
  );
}

function FilaModulo({ modulo, activo, alPulsar }: { modulo: ModuloMenu; activo: boolean; alPulsar: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: activo }}
      onPress={alPulsar}
      style={({ pressed }) => [estilos.fila, activo && estilos.activo, pressed && estilos.presionado]}>
      <SymbolView name={{ android: modulo.icono, web: modulo.icono, ios: 'circle' }} size={22} tintColor={activo ? color.accion : color.secundario} />
      <Text style={[estilos.textoFila, activo && estilos.textoActivo]}>{modulo.etiqueta}</Text>
    </Pressable>
  );
}

export function BotonIcono({ etiqueta, icono, alPulsar }: {
  etiqueta: string;
  icono: 'menu' | 'close' | 'notifications';
  alPulsar: () => void;
}) {
  const ios = { menu: 'line.3.horizontal', close: 'xmark', notifications: 'bell' } as const;
  return (
    <Pressable
      accessibilityLabel={etiqueta}
      accessibilityRole="button"
      hitSlop={4}
      onPress={alPulsar}
      style={({ pressed }) => [estilos.botonIcono, pressed && estilos.presionado]}>
      <SymbolView name={{ android: icono, web: icono, ios: ios[icono] }} size={24} tintColor={color.tinta} />
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  fondo: { backgroundColor: 'rgba(16, 24, 21, 0.45)' },
  panel: {
    position: 'absolute', top: 0, bottom: 0, left: 0,
    backgroundColor: color.blanco,
    borderTopRightRadius: 20, borderBottomRightRadius: 20,
    elevation: 16,
  },
  cabecera: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    paddingHorizontal: 16, paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.borde,
  },
  marca: { flexShrink: 1, minWidth: 0 },
  contenido: { padding: 16, gap: 18 },
  rapidos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rapido: {
    flexBasis: '30%', flexGrow: 1, minHeight: 68, alignItems: 'center', justifyContent: 'center', gap: 4,
    borderRadius: 14, backgroundColor: color.superficie, paddingHorizontal: 4, paddingVertical: 8,
  },
  textoRapido: { color: color.tinta, fontSize: 12, fontWeight: '600' },
  seccion: { gap: 2 },
  tituloSeccion: { color: color.secundario, fontSize: 11, fontWeight: '700', letterSpacing: 1.6, marginBottom: 6, marginLeft: 4 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 48, paddingHorizontal: 12, borderRadius: 12 },
  textoFila: { flex: 1, color: color.tinta, fontSize: 15, fontWeight: '500' },
  textoActivo: { color: color.accion, fontWeight: '700' },
  activo: { backgroundColor: color.menta },
  presionado: { opacity: 0.6 },
  pie: {
    gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.borde,
  },
  correo: { color: color.secundario, fontSize: 12 },
  salir: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    minHeight: 46, borderRadius: 12, backgroundColor: color.rosa,
  },
  textoSalir: { color: color.rosaTexto, fontSize: 15, fontWeight: '700' },
  botonIcono: {
    width: 44, height: 44, alignItems: 'center', justifyContent: 'center',
    borderRadius: 22, borderWidth: 1, borderColor: color.borde, backgroundColor: color.blanco,
  },
});
