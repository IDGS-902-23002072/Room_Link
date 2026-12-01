import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import {
  MONITOR_ADMIN_TOKEN_HEADER,
  createMonitorTokenGuard,
} from "../../src/modules/monitoring-admin/monitoring-admin.guard.js";

const appWith = (expected: string) => {
  const app = new Hono();
  app.get("/panel", createMonitorTokenGuard(expected), (context) => context.json({ ok: true }));
  return app;
};

const call = (app: Hono, token?: string) =>
  app.request("/panel", {
    headers: token === undefined ? {} : { [MONITOR_ADMIN_TOKEN_HEADER]: token },
  });

describe("Guard por token del panel de estado", () => {
  it("deja pasar con el token exacto", async () => {
    const response = await call(appWith("token-de-estado-123"), "token-de-estado-123");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it("rechaza sin cabecera", async () => {
    const response = await call(appWith("token-de-estado-123"));
    expect(response.status).toBe(401);
    expect((await response.json()).code).toBe("MONITOR_TOKEN_INVALID");
  });

  it("rechaza un token equivocado del mismo largo", async () => {
    const response = await call(appWith("token-de-estado-123"), "token-de-estado-124");
    expect(response.status).toBe(401);
  });

  it("rechaza un token equivocado de otro largo", async () => {
    const response = await call(appWith("token-de-estado-123"), "corto");
    expect(response.status).toBe(401);
  });

  it("rechaza la cadena vacía", async () => {
    const response = await call(appWith("token-de-estado-123"), "");
    expect(response.status).toBe(401);
  });

  it("tolera espacios alrededor del token enviado", async () => {
    const response = await call(appWith("token-de-estado-123"), "  token-de-estado-123  ");
    expect(response.status).toBe(200);
  });

  it("sin token configurado cierra el panel en lugar de abrirlo", async () => {
    const response = await call(appWith(""), "lo-que-sea");
    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe("MONITOR_TOKEN_UNSET");
  });

  it("un token configurado con solo espacios también cierra el panel", async () => {
    const response = await call(appWith("   "), "   ");
    expect(response.status).toBe(503);
  });

  it("acepta el token por Authorization: Bearer, como lo manda el panel web", async () => {
    const response = await appWith("token-de-estado-123").request("/panel", {
      headers: { Authorization: "Bearer token-de-estado-123" },
    });
    expect(response.status).toBe(200);
  });

  it("rechaza un Bearer equivocado", async () => {
    const response = await appWith("token-de-estado-123").request("/panel", {
      headers: { Authorization: "Bearer otro-token-distinto" },
    });
    expect(response.status).toBe(401);
  });

  it("la cabecera propia manda sobre Authorization", async () => {
    const response = await appWith("token-de-estado-123").request("/panel", {
      headers: {
        [MONITOR_ADMIN_TOKEN_HEADER]: "token-de-estado-123",
        Authorization: "Bearer basura",
      },
    });
    expect(response.status).toBe(200);
  });

  it("no revela el token esperado en el mensaje de error", async () => {
    const response = await call(appWith("token-secreto-abcdef"), "otro");
    expect(JSON.stringify(await response.json())).not.toContain("token-secreto-abcdef");
  });
});
