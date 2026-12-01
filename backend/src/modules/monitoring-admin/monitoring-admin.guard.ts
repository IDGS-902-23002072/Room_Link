import { timingSafeEqual } from "node:crypto";
import type { MiddlewareHandler } from "hono";
import { every } from "hono/combine";
import {
  createAuthMiddleware,
  requireAdmin,
  type AuthService,
  type AuthVariables,
} from "../auth/index.js";

/** Cabecera del panel desplegado aparte. No se usa en el despliegue de la app. */
export const MONITOR_ADMIN_TOKEN_HEADER = "x-monitor-admin-token";

/**
 * Guard del panel: un único middleware. Se compone con `every` en lugar de
 * pasar una lista, para que el mapa de rutas no dependa de cuántos middlewares
 * trae cada despliegue.
 */
export type MonitoringAdminGuard = MiddlewareHandler<{ Variables: AuthVariables }>;

/**
 * Comparación en tiempo constante. Longitudes distintas se descartan antes de
 * `timingSafeEqual`, que exige buffers del mismo tamaño.
 */
const matchesToken = (supplied: string, expected: string): boolean => {
  const a = Buffer.from(supplied, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
};

/**
 * Guard por token para el servicio de estado desplegado en su propia VM.
 *
 * No consulta `roomlink` ni abre sesión, así que el panel sigue accesible
 * cuando la base principal o la VM de producción están caídas — que es
 * justamente cuando hace falta mirarlo. Un token vacío cierra la puerta:
 * nunca se abre el panel por olvidar la variable de entorno.
 */
export const createMonitorTokenGuard = (
  expected: string,
): MiddlewareHandler<{ Variables: AuthVariables }> => {
  const configured = expected.trim();
  return async (context, next) => {
    // Se acepta la cabecera propia o `Authorization: Bearer`. Lo segundo deja
    // que el cliente del panel web funcione sin cambios contra este servicio,
    // donde no existe sesión y por tanto no hay ambigüedad posible.
    const authorization = context.req.header("Authorization");
    const bearer = authorization?.startsWith("Bearer ")
      ? authorization.slice(7).trim()
      : undefined;
    const supplied = context.req.header(MONITOR_ADMIN_TOKEN_HEADER)?.trim() ?? bearer;
    if (configured.length === 0) {
      return context.json(
        {
          error: "El panel de estado no tiene token configurado.",
          code: "MONITOR_TOKEN_UNSET",
        },
        503,
      );
    }
    if (!supplied || !matchesToken(supplied, configured)) {
      return context.json(
        {
          error: "Token de administración de monitoreo ausente o inválido.",
          code: "MONITOR_TOKEN_INVALID",
        },
        401,
      );
    }
    await next();
  };
};

/** Guard por sesión: el que usa el despliegue de la app sobre `roomlink`. */
export const createMonitorSessionGuard = (authService: AuthService): MonitoringAdminGuard =>
  every(createAuthMiddleware(authService), requireAdmin) as MonitoringAdminGuard;
