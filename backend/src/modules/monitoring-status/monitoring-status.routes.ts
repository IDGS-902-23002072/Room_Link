import { Hono } from "hono";
import type { MiddlewareHandler } from "hono";
import { SLI_CATALOG } from "../../monitoring/sliCatalog.js";
import { SCHEDULE_TASKS } from "../../monitoring/schedule.js";
import type { MonitoringStatusController } from "./monitoring-status.controller.js";

/**
 * Vista pública de estado: solo lectura y sin datos personales — veredictos
 * por día, conteos y los umbrales que ya publica el SLA.
 *
 * Va sin guard a propósito: una página de estado que exige iniciar sesión no
 * sirve cuando lo que está caído es justamente el inicio de sesión.
 */
export const createMonitoringStatusRoutes = (
  controller: MonitoringStatusController,
): Hono => {
  const router = new Hono();
  router.get("/board", controller.board);
  router.get("/catalog", (context) =>
    context.json({
      items: SLI_CATALOG.map((sli) => ({
        sliId: sli.id,
        module: sli.module,
        type: sli.type,
        thresholdMs: sli.thresholdMs,
        sloPercent: sli.sloPercent,
        method: sli.method,
      })),
    }),
  );
  /** Límites del SLA. Públicos: la UI los necesita para validar antes de pedir. */
  router.get("/schedule/limits", (context) =>
    context.json({
      items: SCHEDULE_TASKS.map((task) => ({
        task: task.id,
        label: task.label,
        minInterval: task.minInterval,
        defaultInterval: task.defaultInterval,
        maxInterval: task.maxInterval,
        rationale: task.rationale,
      })),
    }),
  );
  return router;
};

/**
 * Configuración del programador: cambia cada cuánto se lanzan las pruebas, así
 * que va detrás del guard del despliegue que la monta.
 */
export const createMonitoringScheduleRoutes = (
  controller: MonitoringStatusController,
  guard: MiddlewareHandler,
): Hono => {
  const router = new Hono();
  router.get("/", guard, controller.schedule);
  router.put("/:task", guard, controller.updateSchedule);
  return router;
};
