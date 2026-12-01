import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { MarcaRoomLink } from '@/components/MarcaRoomLink';
import { color } from '@/constants/roomlink';

import { BotonIcono, MenuModulos } from './MenuModulos';

/**
 * Header común de las pestañas: ☰ · marca · campana.
 * La marca encoge antes que los botones, así nada se corta en pantallas angostas.
 */
export function BarraSuperior({ extra, style }: { extra?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const [menuAbierto, setMenuAbierto] = useState(false);

  return (
    <View style={[estilos.barra, style]}>
      <BotonIcono etiqueta="Abrir menú de módulos" icono="menu" alPulsar={() => setMenuAbierto(true)} />
      <View style={estilos.marca}>
        <MarcaRoomLink />
      </View>
      <View style={estilos.acciones}>
        {extra}
        <BotonIcono
          etiqueta="Centro de notificaciones"
          icono="notifications"
          alPulsar={() => router.navigate('/notificaciones')}
        />
      </View>
      <MenuModulos alCerrar={() => setMenuAbierto(false)} visible={menuAbierto} />
    </View>
  );
}

const estilos = StyleSheet.create({
  barra: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: color.blanco, paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.borde,
  },
  marca: { flex: 1, minWidth: 0 },
  acciones: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
});
