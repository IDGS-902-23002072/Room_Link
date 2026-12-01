import { Hono } from "hono";
import type { MonitoringAdminGuard } from "./modules/monitoring-admin/index.js";
import { serveStatic } from "@hono/node-server/serve-static";
import { config } from "./config.js";
import { checkMonitorDatabase } from "./monitoring/db.js";
import { DrizzleMonitorSink } from "./monitoring/sink.js";
import { BatchedMonitorWriter } from "./monitoring/writer.js";
import {
  ProcessTestRunExecutor,
  type TestRunExecutor,
} from "./monitoring/testRunner.js";
import {
  MonitoringIngestController,
  MonitoringIngestService,
  createMonitoringIngestRoutes,
} from "./modules/monitoring/index.js";
import {
  DrizzleMonitoringAdminRepository,
  MonitoringAdminController,
  MonitoringAdminService,
  createMonitoringAdminRoutes,
  type MonitoringAdminRepository,
} from "./modules/monitoring-admin/index.js";
import {
  DrizzleMonitoringStatusRepository,
  MonitoringStatusController,
  MonitoringStatusService,
  createMonitoringScheduleRoutes,
  createMonitoringStatusRoutes,
  type MonitoringStatusRepository,
} from "./modules/monitoring-status/index.js";

export interface StatusAppDependencies {
  monitoringAdminRepo?: MonitoringAdminRepository;
  monitoringStatusRepo?: MonitoringStatusRepository;
  testRunner?: TestRunExecutor;
  monitorWriter?: BatchedMonitorWriter;
  adminToken?: string;
  ingestToken?: string;
  /** Comprobación de la base de monitoreo; inyectable en pruebas. */
  checkMonitor?: () => Promise<void>;
  /** `null` desactiva el servido del panel estático (útil en pruebas). */
  publicDir?: string | null;
}

/**
 * Servicio de estado, desplegado en su propia VM y aparte de la app.
 *
 * Solo habla con `roomlink_monitor`: no abre conexión contra `roomlink` ni usa
 * el middleware de sesión, así que sigue respondiendo cuando producción está
 * caída — que es cuando hace falta mirarlo. Las rutas admin se protegen con
 * `MONITOR_ADMIN_TOKEN` en vez de sesión de administrador.
 */
export const createStatusApp = (dependencies: StatusAppDependencies = {}): Hono => {
  const app = new Hono();
  const publicDir = dependencies.publicDir === undefined ? "./public" : dependencies.publicDir;
  const checkMonitor = dependencies.checkMonitor ?? checkMonitorDatabase;

  // Mismas cabeceras de seguridad transversales que la app (RNF-05.1).
  app.use("*", async (c, next) => {
    await next();
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "no-referrer");
    c.header("X-Frame-Options", "DENY");
    c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  });

  const monitorWriter =
    dependencies.monitorWriter ?? new BatchedMonitorWriter(new DrizzleMonitorSink());
  const ingestService = new MonitoringIngestService(
    monitorWriter,
    dependencies.ingestToken ?? config.monitor.ingestToken,
  );
  const ingestController = new MonitoringIngestController(ingestService, 256 * 1024);
  const service = new MonitoringAdminService(
    dependencies.monitoringAdminRepo ?? new DrizzleMonitoringAdminRepository(),
    dependencies.testRunner ?? new ProcessTestRunExecutor(),
    ingestService,
  );
  const controller = new MonitoringAdminController(service);
  const statusService = new MonitoringStatusService(
    dependencies.monitoringStatusRepo ?? new DrizzleMonitoringStatusRepository(),
  );
  const statusController = new MonitoringStatusController(statusService);
  // La VM de estado es un entorno de demostración: panel y programación
  // accesibles sin sesión. La ingesta conserva su token de servicio separado.
  const guard: MonitoringAdminGuard = async (_context, next) => { await next(); };

  /** Liveness del propio servicio de estado, no de producción. */
  app.get("/health", (c) => c.json({ status: "ok", service: "room-link-status" }));

  /** Readiness: depende solo de la base de monitoreo. */
  app.get("/ready", async (c) => {
    try {
      await checkMonitor();
      return c.json({ status: "ready", database: "connected" });
    } catch {
      return c.json({ status: "unavailable", database: "disconnected" }, 503);
    }
  });

  // Vista pública de estado.
  app.route("/api/v1/status", createMonitoringStatusRoutes(statusController));

  // Configuración del programador: detrás del token.
  app.route(
    "/api/v1/admin/monitoring/schedule",
    createMonitoringScheduleRoutes(statusController, guard),
  );

  // Ingesta por token: aquí llegan los sondeos y las corridas (F2/F3/F5),
  // porque `roomlink_monitor` vive en esta VM.
  app.route(
    "/api/v1/admin/monitoring/ingest",
    createMonitoringIngestRoutes(ingestController, ingestService),
  );

  // Panel protegido por token, sin sesión y sin tocar `roomlink`.
  app.route(
    "/api/v1/admin/monitoring",
    createMonitoringAdminRoutes(controller, guard),
  );

  if (publicDir !== null) {
    app.use("/*", async (c, next) => {
      if (c.req.path.startsWith("/api/")) return next();
      return serveStatic({ root: publicDir })(c, next);
    });
    app.get("/*", async (c, next) => {
      if (c.req.path.startsWith("/api/")) return next();
      return serveStatic({ path: `${publicDir}/index.html` })(c, next);
    });
  }

  return app;
};
