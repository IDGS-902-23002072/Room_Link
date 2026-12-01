import type { Context } from "hono";
import { AppError, errorResponse } from "../../shared/AppError.js";
import type { MonitoringStatusService } from "./monitoring-status.service.js";

export class MonitoringStatusController {
  constructor(private readonly service: MonitoringStatusService) {}

  board = async (c: Context): Promise<Response> =>
    this.handle(c, async () => c.json(await this.service.board(c.req.query())));

  schedule = async (c: Context): Promise<Response> =>
    this.handle(c, async () => c.json(await this.service.schedule()));

  updateSchedule = async (c: Context): Promise<Response> =>
    this.handle(c, async () => {
      const contentType = c.req.header("content-type") ?? "";
      if (!contentType.toLowerCase().includes("application/json")) {
        throw new AppError("Se requiere Content-Type: application/json.", 400, "BODY_CONTENT_TYPE");
      }
      const body = await c.req.json().catch(() => {
        throw new AppError("El cuerpo no es JSON válido.", 400, "BODY_INVALID");
      });
      return c.json(await this.service.updateSchedule(c.req.param("task") ?? "", body));
    });

  /** Un fallo de monitoreo nunca debe caerse sin respuesta JSON. */
  private async handle(c: Context, work: () => Promise<Response>): Promise<Response> {
    try {
      return await work();
    } catch (error) {
      const response = errorResponse(error);
      return c.json({ error: response.error, code: response.code }, response.status as 400);
    }
  }
}
