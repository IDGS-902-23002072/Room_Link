import { serve } from "@hono/node-server";
import { createStatusApp } from "./status-app.js";
import { startScheduler } from "./monitoring/scheduler.js";

/**
 * Punto de entrada del servicio de estado. Corre en su propia VM, con su
 * propio puerto y su propia unidad de systemd, aparte de la API de la app.
 */
const port = Number(process.env.STATUS_PORT ?? "3100");
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error(`STATUS_PORT inválido: ${process.env.STATUS_PORT}`);
}

const app = createStatusApp();

// El programador vive en este proceso: si la VM de estado está en pie, los
// sondeos y las suites siguen corriendo aunque producción no responda.
const scheduler = startScheduler();

serve({ fetch: app.fetch, port }, ({ port: bound }) => {
  console.log(
    JSON.stringify({
      origin: "status",
      event: "listening",
      url: `http://localhost:${bound}`,
    }),
  );
});

const stop = (signal: string): void => {
  scheduler.stop();
  console.log(JSON.stringify({ origin: "status", event: "stopped", signal }));
  process.exit(0);
};

process.on("SIGTERM", () => stop("SIGTERM"));
process.on("SIGINT", () => stop("SIGINT"));
