/** 서버 API 호출 (세션 토큰은 이 기기에만 저장) */
const SESSION_KEY = "ew-session";
const GUEST_KEY = "ew-guest";

export const session = {
  get token() { try { return localStorage.getItem(SESSION_KEY) ?? ""; } catch { return ""; } },
  set(t: string) { localStorage.setItem(SESSION_KEY, t); },
  clear() { localStorage.removeItem(SESSION_KEY); },
  saveGuest(code: string, pass: string) { localStorage.setItem(GUEST_KEY, JSON.stringify({ code, secret: pass })); },
  guest(): { code: string; secret: string } | null { try { return JSON.parse(localStorage.getItem(GUEST_KEY) ?? "null"); } catch { return null; } },
};

export class ApiError extends Error {
  constructor(public code: string, public status: number) { super(code); }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function api<T = any>(method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<T> {
  const headers: Record<string, string> = { ...extra };
  if (session.token) headers.authorization = `Bearer ${session.token}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  let r: Response;
  try {
    r = await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError("network", 0);
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(data.error ?? "network", r.status);
  return data as T;
}

export const ERRORS: Record<string, string> = {
  unauthorized: "다시 로그인해 주세요", bad_credentials: "코드 또는 비밀값이 맞지 않습니다", bad_name: "이름은 2~12자로 입력해 주세요",
  name_taken: "이미 쓰고 있는 이름입니다", character_limit: "캐릭터는 계정당 3명까지 만들 수 있습니다", zone_locked: "아직 갈 수 없는 지역입니다",
  skill_too_low: "생활 스킬 레벨이 부족합니다", not_enough_materials: "재료가 부족합니다", not_enough_gold: "골드가 부족합니다",
  insufficient_points: "포인트가 부족합니다", quest_not_ready: "아직 완료하지 않았습니다", already_attended: "오늘은 이미 출석했습니다",
  wrong_class: "다른 직업의 장비입니다", level_too_low: "레벨이 부족합니다", bag_full: "가방이 가득 찼습니다", item_not_sellable: "잠겨 있거나 장착 중인 장비입니다",
  not_enough_points: "능력치 포인트가 부족합니다", rate_limited: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요",
  bitpark_auth_disabled: "비트파크 로그인이 아직 연결되지 않았습니다", account_suspended: "이용이 제한된 계정입니다", network: "서버에 연결할 수 없습니다",
  admin_unauthorized: "관리자 키가 맞지 않습니다", admin_forbidden: "이 역할로는 할 수 없는 작업입니다", hold_not_over: "환불 가능 기간이 아직 남았습니다",
  not_pending: "대기 중인 주문이 아닙니다", test_mode_disabled: "테스트 모드가 꺼져 있습니다", out_of_range: "허용 범위를 벗어난 값입니다",
  max_enhance: "이미 최대 강화 단계입니다", not_equipment: "장비만 강화할 수 있습니다", item_not_found: "아이템을 찾을 수 없습니다",
  bad_guild_name: "길드 이름은 2~12자로 입력해 주세요", guild_name_taken: "이미 있는 길드 이름입니다", already_in_guild: "이미 길드에 가입되어 있습니다",
  guild_full: "길드 인원이 가득 찼습니다", guild_cooldown: "길드를 떠난 뒤 1시간 동안은 가입 · 창설할 수 없습니다", not_in_guild: "길드에 가입되어 있지 않습니다",
  leader_must_transfer: "길드원이 남아 있으면 길드장을 넘긴 뒤 떠날 수 있습니다", guild_forbidden: "길드 권한이 없습니다", guild_not_found: "길드를 찾을 수 없습니다",
  member_not_found: "길드원을 찾을 수 없습니다", bad_amount: "금액을 확인해 주세요", no_boss_rewards: "받을 보스 보상이 없습니다",
  arena_bad_target: "도전할 수 없는 상대입니다", arena_self: "내 계정의 캐릭터에게는 도전할 수 없습니다", no_arena_entries: "오늘 아레나 도전 횟수를 모두 썼습니다", arena_same_target: "같은 상대에게는 하루 2번까지 도전할 수 있습니다",
  bad_skill: "배울 수 없는 스킬입니다", no_skill_points: "남은 스킬 포인트가 없습니다", skill_max_level: "이미 최대 레벨입니다", no_skills: "초기화할 스킬이 없습니다",
  bad_dungeon: "없는 던전입니다", no_dungeon_entries: "오늘 던전 입장 횟수를 모두 썼습니다", pet_limit: "펫은 20마리까지 데리고 있을 수 있습니다",
  pet_not_found: "펫을 찾을 수 없습니다", pet_max_level: "이미 최대 레벨입니다", not_pet_food: "먹일 수 없는 재료입니다", bad_quantity: "개수를 확인해 주세요",
};
export const errText = (e: unknown) => (e instanceof ApiError ? ERRORS[e.code] ?? e.code : "알 수 없는 오류");
