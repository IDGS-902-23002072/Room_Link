/**
 * Resuelve el correo de un actor a partir de su id de usuario. Vive aquí (capa
 * compartida) para que tanto la bitácora de actividad (`roomlink`) como el panel
 * de monitoreo (que lee `roomlink_monitor`, una base aislada) puedan adjuntar el
 * correo sin que sus repositorios crucen de base: la resolución ocurre en la app,
 * contra `roomlink.auth_users`.
 */
export interface ActorEmailResolver {
  /** Correo por id. Los ids sin correo o inexistentes quedan fuera del mapa. */
  byIds(ids: string[]): Promise<Map<string, string>>;
}
