/** 환경 변수 (서버 시작 때 한 번 읽는다) */
export type AdminRole = "super" | "game" | "economy" | "sales" | "support";
export const ADMIN_ROLES: AdminRole[] = ["super", "game", "economy", "sales", "support"];

export interface ServerConfig {
  databaseUrl: string;
  port: number;
  adminKeys: Map<string, AdminRole>;
  bitparkJwtSecret: string;
  bitparkJwtIssuer: string;
  salesWebhookSecret: string;
  salesTestMode: boolean;
  trustProxy: boolean;
  /** Unity WebGL 빌드 폴더 (있으면 /3d/ 에서 제공). 비우면 끔 */
  unityWebglDir?: string;
}

export function parseAdminKeys(raw: string | undefined): Map<string, AdminRole> {
  const m = new Map<string, AdminRole>();
  for (const part of (raw ?? "").split(",")) {
    const [key, role] = part.split(":").map((s) => s.trim());
    // 짧은 키는 받지 않는다 (추측 방지)
    if (key && key.length >= 16 && ADMIN_ROLES.includes(role as AdminRole)) m.set(key, role as AdminRole);
  }
  return m;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  return {
    databaseUrl: env.DATABASE_URL ?? "postgres://postgres@127.0.0.1:5432/eternal_dev",
    port: Number(env.PORT ?? 3301),
    adminKeys: parseAdminKeys(env.ADMIN_KEYS),
    bitparkJwtSecret: env.BITPARK_JWT_SECRET ?? "",
    bitparkJwtIssuer: env.BITPARK_JWT_ISSUER ?? "bitpark",
    salesWebhookSecret: env.SALES_WEBHOOK_SECRET ?? "",
    salesTestMode: (env.SALES_TEST_MODE ?? "false") === "true",
    trustProxy: env.TRUST_PROXY === "true",
    unityWebglDir: env.UNITY_WEBGL_DIR ?? "",
  };
}
