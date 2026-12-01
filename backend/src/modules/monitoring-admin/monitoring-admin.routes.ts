import { Hono } from "hono";
import type { AuthVariables } from "../auth/index.js";
import type { MonitoringAdminController } from "./monitoring-admin.controller.js";
import type { MonitoringAdminGuard } from "./monitoring-admin.guard.js";

/**
 * Rutas del panel. El guard se inyecta para que el mismo mapa de rutas sirva a
 * los dos despliegues: la app lo monta con sesión de admin sobre `roomlink` y
 * el servicio de estado lo monta con token, sin depender de esa base.
 */
export const createMonitoringAdminRoutes = (
  controller: MonitoringAdminController,
  guard: MonitoringAdminGuard,
): Hono<{ Variables: AuthVariables }> => {
  const router = new Hono<{ Variables: AuthVariables }>();
  // No se usa `use("*")`: la ingesta por token vive bajo el mismo prefijo.
  router.get("/summary", guard, controller.summary);
  router.get("/slis", guard, controller.slis);
  router.get("/tests/suites", guard, controller.suites);
  router.post("/tests/run", guard, controller.runTests);
  router.get("/tests/runs", guard, controller.runs);
  router.get("/tests/runs/:id", guard, controller.run);
  router.get("/logbook", guard, controller.logbook);
  router.get("/export/requests.csv", guard, controller.exportRequests);
  router.get("/export/activity.csv", guard, controller.exportActivity);
  return router;
};
