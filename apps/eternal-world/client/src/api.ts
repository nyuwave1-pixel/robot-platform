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
};
export const errText = (e: unknown) => (e instanceof ApiError ? ERRORS[e.code] ?? e.code : "알 수 없는 오류");
