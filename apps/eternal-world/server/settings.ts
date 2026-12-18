/** 운영 설정 (관리자에서 바꾸는 값). 기본값 + DB(game_config) 덮어쓰기 */
import type { AdminRole } from "./config";
import type { Db, Tx } from "./db";
import { GameError } from "./db";
import { DEFAULT_ARENA_DAILY_ENTRIES, DEFAULT_DUNGEON_DAILY_ENTRIES, DEFAULT_OFFLINE_CAP_HOURS } from "../shared/data";

interface SettingDef { def: number | boolean; min?: number; max?: number; roles: AdminRole[]; label: string }

export const SETTINGS = {
  offline_cap_hours: { def: DEFAULT_OFFLINE_CAP_HOURS, min: 1, max: 24, roles: ["game"], label: "오프라인 보상 최대 보관 시간(시간)" },
  gp_daily_cap: { def: 300, min: 0, max: 100000, roles: ["economy"], label: "계정당 하루 GP 획득 상한" },
  sales_hold_days: { def: 7, min: 0, max: 60, roles: ["sales"], label: "주문 확정 대기(환불 가능) 기간(일)" },
  sp_buyer_rate: { def: 0.005, min: 0, max: 0.1, roles: ["sales"], label: "구매자 SP 적립률 (결제 금액 대비)" },
  sp_referrer_rate: { def: 0.01, min: 0, max: 0.1, roles: ["sales"], label: "추천인 SP 적립률 (결제 금액 대비)" },
  sales_enabled: { def: true, roles: ["sales"], label: "세일즈 SP 적립 사용" },
  boss_enabled: { def: true, roles: ["game"], label: "월드 보스 사용" },
  boss_respawn_minutes: { def: 60, min: 1, max: 1440, roles: ["game"], label: "월드 보스 처치 후 재등장까지(분)" },
  boss_hp_scale: { def: 1, min: 0.05, max: 20, roles: ["game"], label: "월드 보스 체력 배율" },
  dungeon_daily_entries: { def: DEFAULT_DUNGEON_DAILY_ENTRIES, min: 0, max: 20, roles: ["game"], label: "캐릭터당 하루 던전 입장 횟수" },
  arena_daily_entries: { def: DEFAULT_ARENA_DAILY_ENTRIES, min: 0, max: 30, roles: ["game"], label: "캐릭터당 하루 아레나 도전 횟수" },
} satisfies Record<string, SettingDef>;

export type SettingKey = keyof typeof SETTINGS;
export type Settings = { [K in SettingKey]: (typeof SETTINGS)[K]["def"] };

export function defaults(): Settings {
  return Object.fromEntries(Object.entries(SETTINGS).map(([k, v]) => [k, v.def])) as Settings;
}

export async function loadSettings(db: Db | Tx): Promise<Settings> {
  const s = defaults() as Record<string, unknown>;
  const rows = (await db.query("select key, value from game_config")).rows as { key: string; value: unknown }[];
  for (const r of rows) if (r.key in SETTINGS) s[r.key] = r.value;
  return s as Settings;
}

export function validateSetting(key: string, value: unknown): number | boolean {
  const d = (SETTINGS as Record<string, SettingDef>)[key];
  if (!d) throw new GameError("unknown_setting", 404);
  if (typeof d.def === "boolean") {
    if (typeof value !== "boolean") throw new GameError("bad_value");
    return value;
  }
  if (typeof value !== "number" || !isFinite(value)) throw new GameError("bad_value");
  if ((d.min !== undefined && value < d.min) || (d.max !== undefined && value > d.max)) throw new GameError("out_of_range");
  return value;
}

export function canEditSetting(role: AdminRole, key: string) {
  const d = (SETTINGS as Record<string, SettingDef>)[key];
  return !!d && (role === "super" || d.roles.includes(role));
}
