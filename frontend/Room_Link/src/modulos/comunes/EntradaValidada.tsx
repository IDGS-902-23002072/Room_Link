import { Alert, TextInput, type TextInputProps } from 'react-native';

import {
  esTextoPermitido,
  esEntradaTelefono,
} from './validacionCampos';

export function EntradaValidada({ onChangeText, ...props }: TextInputProps) {
  return (
    <TextInput
      {...props}
      inputMode={props.keyboardType === 'phone-pad' ? 'numeric' : props.inputMode}
      onChangeText={onChangeText && ((valor) => {
        if (props.keyboardType === 'phone-pad' && !esEntradaTelefono(valor)) {
          Alert.alert('Revisa el teléfono', 'Usa hasta 30 caracteres: números, espacios, +, paréntesis, punto o guion.');
          return;
        }
        if (!esTextoPermitido(valor, Boolean(props.multiline))) {
          Alert.alert('Revisa el campo', 'El texto contiene caracteres invisibles no permitidos.');
          return;
        }
        onChangeText(valor);
      })}
    />
  );
}
