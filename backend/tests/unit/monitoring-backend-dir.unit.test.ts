import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { findBackendDir } from "../../src/monitoring/testRunner.js";

/**
 * El ejecutor de suites lanza `npm run ...` desde la raíz del backend. Con un
 * número fijo de niveles, el build quedaba apuntando a `backend/dist`, que no
 * tiene `package.json`, y toda corrida desde el panel fallaba en el despliegue.
 */
const root = mkdtempSync(resolve(tmpdir(), "roomlink-backend-dir-"));
writeFileSync(resolve(root, "package.json"), '{"name":"room-link-backend"}');

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("Raíz del backend para el ejecutor de suites", () => {
  it("la encuentra desde las fuentes (src/monitoring)", () => {
    const from = resolve(root, "src/monitoring");
    mkdirSync(from, { recursive: true });
    expect(findBackendDir(from)).toBe(root);
  });

  it("la encuentra desde el build (dist/src/monitoring), que es como corre el despliegue", () => {
    const from = resolve(root, "dist/src/monitoring");
    mkdirSync(from, { recursive: true });
    expect(findBackendDir(from)).toBe(root);
  });

  it("nunca devuelve un directorio sin package.json", () => {
    const from = resolve(root, "dist/src/monitoring");
    mkdirSync(from, { recursive: true });
    const found = findBackendDir(from);
    expect(found).not.toBe(resolve(root, "dist"));
    expect(found).not.toBe(resolve(root, "dist/src"));
  });

  it("se detiene sin colgarse cuando no hay package.json en ningún ancestro", () => {
    const orphan = mkdtempSync(resolve(tmpdir(), "roomlink-sin-paquete-"));
    const from = resolve(orphan, "a/b/c");
    mkdirSync(from, { recursive: true });
    expect(() => findBackendDir(from)).not.toThrow();
    rmSync(orphan, { recursive: true, force: true });
  });
});
