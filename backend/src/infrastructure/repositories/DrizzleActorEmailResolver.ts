import { inArray } from "drizzle-orm";
import type { MySql2Database } from "drizzle-orm/mysql2";
import { authUsers } from "../../db/schema/auth.js";
import type { ActorEmailResolver } from "../../shared/ActorEmailResolver.js";

/** Lee `roomlink.auth_users` para mapear id → correo en lotes. */
export class DrizzleActorEmailResolver implements ActorEmailResolver {
  constructor(private readonly db: MySql2Database<any>) {}

  async byIds(ids: string[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter((id) => id.length > 0))];
    if (unique.length === 0) return new Map();
    const rows = await this.db
      .select({ id: authUsers.id, email: authUsers.email })
      .from(authUsers)
      .where(inArray(authUsers.id, unique));
    return new Map(rows.map((row) => [row.id, row.email]));
  }
}
