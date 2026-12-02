import { useRouter } from 'expo-router';
import { useState } from 'react';

import { iniciarSesion } from '@/auth/api-auth';
import { entrarConGoogle, googleDisponible } from '@/auth/google-sign-in';
import { errorCorreo } from '@/auth/validaciones';
import { Aviso, BotonPrimario, Campo, Enlace, PantallaAuth } from '@/auth/ui';

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [validar, setValidar] = useState(false);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  async function entrar() {
    if (cargando) return;
    setValidar(true);
    setError('');
    if (errorCorreo(email) || !password) return;
    setCargando(true);
    try {
      await iniciarSesion(email.trim(), password);
      // El gating del root layout redirige a las pestañas al detectar sesión.
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo iniciar sesión.');
    } finally {
      setCargando(false);
    }
  }

  async function google() {
    if (cargando) return;
    setError('');
    setCargando(true);
    try {
      await entrarConGoogle(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo continuar con Google.');
    } finally {
      setCargando(false);
    }
  }

  return (
    <PantallaAuth
      titulo="Inicia sesión"
    >
      <Campo
        etiqueta="Correo electrónico"
        testID="login-email"
        error={validar ? errorCorreo(email) : undefined}
        valor={email}
        onChangeText={setEmail}
        placeholder="tu@correo.com"
        keyboardType="email-address"
      />
      <Campo
        etiqueta="Contraseña"
        testID="login-password"
        error={validar ? (!password ? 'Escribe tu contraseña.' : '') : undefined}
        valor={password}
        onChangeText={setPassword}
        placeholder="••••••••"
        secure
      />
      <Aviso texto={error} tono="error" />
      <BotonPrimario etiqueta="Iniciar sesión" onPress={entrar} cargando={cargando} />
      {googleDisponible && <BotonPrimario etiqueta="Continuar con Google" onPress={google} cargando={cargando} variante="contorno" />}
      <Enlace
        etiqueta="¿Olvidaste tu contraseña?"
        onPress={() => router.push('/(auth)/recuperar')}
      />
      <Enlace
        etiqueta="¿Eres nuevo? Crea tu cuenta"
        onPress={() => router.push('/(auth)/registro')}
      />
    </PantallaAuth>
  );
}
