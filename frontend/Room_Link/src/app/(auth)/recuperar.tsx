import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { restablecerPassword, solicitarRecuperacion } from '@/auth/api-auth';
import { errorCorreo, errorClaveNueva } from '@/auth/validaciones';
import { Aviso, BotonPrimario, Campo, Enlace, PantallaAuth } from '@/auth/ui';

export default function Recuperar() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const codigoInicial = typeof token === 'string' ? token : '';
  return <FormularioRecuperacion key={codigoInicial} codigoInicial={codigoInicial} />;
}

function FormularioRecuperacion({ codigoInicial }: { codigoInicial: string }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [token, setToken] = useState(codigoInicial);
  const [password, setPassword] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [validar, setValidar] = useState(false);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  const [conCodigo, setConCodigo] = useState(Boolean(codigoInicial));

  function cambiarPaso() {
    setConCodigo(!conCodigo);
    setValidar(false);
    setError('');
    setMensaje('');
  }

  async function enviarEnlace() {
    setError('');
    setMensaje('');
    if (cargando) return;
    setValidar(true);
    if (errorCorreo(email)) return;
    setCargando(true);
    try {
      setMensaje(await solicitarRecuperacion(email.trim()));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo enviar el enlace.');
    } finally {
      setCargando(false);
    }
  }

  async function guardar() {
    setError('');
    setMensaje('');
    if (cargando) return;
    setValidar(true);
    if (!token.trim() || errorClaveNueva(password)) return;
    setCargando(true);
    try {
      setMensaje(await restablecerPassword(token.trim(), password));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo restablecer la contraseña.');
    } finally {
      setCargando(false);
    }
  }

  return (
    <PantallaAuth
      titulo="Recupera tu acceso"
      subtitulo={conCodigo ? "Escribe el código de tu correo y elige una contraseña." : "Te enviaremos un enlace a tu correo."}
    >
      {conCodigo ? (
        <>
          <Campo
            etiqueta="Código del enlace"
            error={validar && !token.trim() ? "Escribe el código del enlace." : undefined}
            valor={token}
            onChangeText={setToken}
            placeholder="Pégalo desde el correo"
          />
          <Campo
            etiqueta="Nueva contraseña"
            error={validar ? errorClaveNueva(password) : undefined}
            valor={password}
            onChangeText={setPassword}
            placeholder="••••••••••"
            secure
          />
          <BotonPrimario
            etiqueta="Guardar nueva contraseña"
            onPress={guardar}
            cargando={cargando}
            variante="contorno"
          />
        </>
      ) : (
        <>
          <Campo
            etiqueta="Correo electrónico"
            error={validar ? errorCorreo(email) : undefined}
            valor={email}
            onChangeText={setEmail}
            placeholder="tu@correo.com"
            keyboardType="email-address"
          />
          <BotonPrimario etiqueta="Enviar enlace" onPress={enviarEnlace} cargando={cargando} />
        </>
      )}
      <Aviso texto={error} tono="error" />
      <Aviso texto={mensaje} tono="ok" />
      {!cargando && <Enlace etiqueta={conCodigo ? "Solicitar otro enlace" : "Ya tengo un código"} onPress={cambiarPaso} />}
      <Enlace etiqueta="Volver a iniciar sesión" onPress={() => router.replace('/(auth)/login')} />
    </PantallaAuth>
  );
}
