/**
 * 인증.
 *  - 비트파크 회원: 비트파크 서버가 발급한 HS256 토큰(sub = 회원 ID)을 검증해서만 들어온다. 게임 서버는 회원 권한을 만들지 않는다.
 *  - 게스트: 비트파크 연결 전에 바로 플레이할 수 있는 임시 계정 (코드 + 비밀값). 나중에 비트파크 토큰으로 연결한다.
 *  - 세션 토큰은 무작위 32바이트, DB 에는 해시만 저장한다.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Db, Tx } from "./db";
import { GameError, tx } from "./db";

export const SESSION_DAYS = 30;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 헷갈리는 글자(0 O 1 I) 제외

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function randomCode(len = 6): string {
  const b = randomBytes(len);
  return Array.from(b, (x) => CODE_ALPHABET[x % CODE_ALPHABET.length]).join("");
}

export function cleanName(raw: unknown, max = 12): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.normalize("NFC").replace(/[\u0000-\u001f\u007f<>&"'`\\]/g, "").trim();
  if (s.length < 2 || s.length > max) return null;
  return s;
}

// ───────── 비트파크 토큰 (JWT HS256) ─────────
export interface BitparkClaims { sub: string; name?: string; iss?: string; exp?: number; iat?: number }

const b64url = (b: Buffer) => b.toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const unb64url = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");

export function verifyBitparkToken(token: string, secret: string, issuer: string, nowSec = Math.floor(Date.now() / 1000)): BitparkClaims {
  if (!secret) throw new GameError("bitpark_auth_disabled", 503);
  const parts = typeof token === "string" ? token.split(".") : [];
  if (parts.length !== 3) throw new GameError("bad_token", 401);
  let header: { alg?: string; typ?: string };
  let claims: BitparkClaims;
  try {
    header = JSON.parse(unb64url(parts[0]).toString("utf8"));
    claims = JSON.parse(unb64url(parts[1]).toString("utf8"));
  } catch {
    throw new GameError("bad_token", 401);
  }
  if (header.alg !== "HS256") throw new GameError("bad_token", 401);
  const expect = createHmac("sha256", secret).update(`${parts[0]}.${parts[1]}`).digest();
  const got = unb64url(parts[2]);
  if (got.length !== expect.length || !timingSafeEqual(got, expect)) throw new GameError("bad_token", 401);
  if (typeof claims.sub !== "string" || !claims.sub || claims.sub.length > 128) throw new GameError("bad_token", 401);
  if (claims.iss !== issuer) throw new GameError("bad_token", 401);
  if (typeof claims.exp !== "number" || claims.exp < nowSec) throw new GameError("token_expired", 401);
  return claims;
}

/** 테스트 · 개발용 토큰 발급 (운영에서는 비트파크 서버가 발급한다) */
export function signBitparkToken(claims: BitparkClaims, secret: string): string {
  const h = b64url(Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const p = b64url(Buffer.from(JSON.stringify(claims)));
  const s = b64url(createHmac("sha256", secret).update(`${h}.${p}`).digest());
  return `${h}.${p}.${s}`;
}

// ───────── 계정 · 세션 ─────────
export interface Account { id: string; kind: "guest" | "bitpark"; display_name: string; referral_code: string; referred_by: string | null; status: string; guest_code: string | null; bitpark_user_id: string | null }

async function uniqueReferralCode(c: Tx): Promise<string> {
  for (let i = 0; i < 10; i++) {
    const code = randomCode(8);
    const r = await c.query("select 1 from accounts where referral_code = $1", [code]);
    if (!r.rowCount) return code;
  }
  throw new GameError("try_again", 503);
}

async function resolveReferrer(c: Tx, referralCode: unknown): Promise<string | null> {
  if (typeof referralCode !== "string" || !/^[A-Z0-9]{8}$/.test(referralCode)) return null;
  const r = await c.query("select id from accounts where referral_code = $1 and status = 'active'", [referralCode]);
  return r.rowCount ? r.rows[0].id : null;
}

async function newSession(c: Tx, accountId: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  await c.query("insert into sessions(token_hash, account_id, expires_at) values ($1, $2, now() + ($3 || ' days')::interval)", [sha256(token), accountId, String(SESSION_DAYS)]);
  await c.query("update accounts set last_login_at = now() where id = $1", [accountId]);
  return token;
}

export async function createGuest(db: Db, nameRaw: unknown, referralCode: unknown) {
  const name = cleanName(nameRaw, 24) ?? "모험가";
  return tx(db, async (c) => {
    const secret = randomBytes(16).toString("hex");
    let code = "";
    for (let i = 0; i < 10 && !code; i++) {
      const cand = randomCode(6);
      if (!(await c.query("select 1 from accounts where guest_code = $1", [cand])).rowCount) code = cand;
    }
    if (!code) throw new GameError("try_again", 503);
    const referrer = await resolveReferrer(c, referralCode);
    const r = await c.query(
      "insert into accounts(kind, guest_code, secret_hash, display_name, referral_code, referred_by) values ('guest', $1, $2, $3, $4, $5) returning id",
      [code, sha256(secret), name, await uniqueReferralCode(c), referrer],
    );
    const token = await newSession(c, r.rows[0].id);
    return { token, code, secret, accountId: r.rows[0].id as string };
  });
}

export async function loginGuest(db: Db, code: unknown, secret: unknown) {
  if (typeof code !== "string" || typeof secret !== "string" || !/^[A-Z0-9]{6}$/.test(code) || !/^[0-9a-f]{32}$/.test(secret)) throw new GameError("bad_credentials", 401);
  return tx(db, async (c) => {
    const r = await c.query("select id, secret_hash, status from accounts where guest_code = $1 and kind = 'guest'", [code]);
    const row = r.rows[0];
    const ok = row && timingSafeEqual(Buffer.from(row.secret_hash), Buffer.from(sha256(secret)));
    if (!ok) throw new GameError("bad_credentials", 401);
    if (row.status !== "active") throw new GameError("account_suspended", 403);
    return { token: await newSession(c, row.id) };
  });
}

/** 비트파크 토큰으로 로그인 (처음이면 계정을 만든다) */
export async function loginBitpark(db: Db, claims: BitparkClaims, referralCode: unknown) {
  return tx(db, async (c) => {
    let r = await c.query("select id, status from accounts where bitpark_user_id = $1", [claims.sub]);
    if (!r.rowCount) {
      const name = cleanName(claims.name, 24) ?? "비트파크 회원";
      const referrer = await resolveReferrer(c, referralCode);
      r = await c.query(
        "insert into accounts(kind, bitpark_user_id, display_name, referral_code, referred_by) values ('bitpark', $1, $2, $3, $4) on conflict (bitpark_user_id) do nothing returning id, status",
        [claims.sub, name, await uniqueReferralCode(c), referrer],
      );
      if (!r.rowCount) r = await c.query("select id, status from accounts where bitpark_user_id = $1", [claims.sub]);
    }
    if (r.rows[0].status !== "active") throw new GameError("account_suspended", 403);
    return { token: await newSession(c, r.rows[0].id), accountId: r.rows[0].id as string };
  });
}

/** 게스트 계정을 비트파크 회원에 연결 (진행은 그대로, 이후 비트파크 로그인으로 들어온다) */
export async function linkBitpark(db: Db, accountId: string, claims: BitparkClaims) {
  return tx(db, async (c) => {
    const taken = await c.query("select id from accounts where bitpark_user_id = $1", [claims.sub]);
    if (taken.rowCount && taken.rows[0].id !== accountId) throw new GameError("bitpark_already_linked", 409);
    const r = await c.query("update accounts set kind = 'bitpark', bitpark_user_id = $2, guest_code = null, secret_hash = null where id = $1 and kind = 'guest' returning id", [accountId, claims.sub]);
    if (!r.rowCount && !taken.rowCount) throw new GameError("not_guest", 409);
    return { ok: true };
  });
}

export async function accountFromToken(db: Db, token: string | undefined): Promise<Account | null> {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const r = await db.query(
    `select a.id, a.kind, a.display_name, a.referral_code, a.referred_by, a.status, a.guest_code, a.bitpark_user_id
       from sessions s join accounts a on a.id = s.account_id
      where s.token_hash = $1 and s.expires_at > now()`,
    [sha256(token)],
  );
  return r.rowCount ? (r.rows[0] as Account) : null;
}

export async function logout(db: Db, token: string) {
  await db.query("delete from sessions where token_hash = $1", [sha256(token)]);
}
