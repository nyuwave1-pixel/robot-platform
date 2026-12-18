import { NextResponse } from "next/server";
import type { AiInsightRequest } from "@/lib/aiInsight";
import { loadConfig } from "@/server/config";
import { GeminiError, generateInsight, geminiConfigured } from "@/server/gemini";
import { HIGHER_IS_BETTER, type CategoryScores } from "@/lib/analysis/types";
import { ZONE_INDEX } from "@/lib/analysis/zones";
import { ROUTINES } from "@/lib/care/knowledge";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BODY = 600_000; // base64 JPEG(≤640px) + 지수 요약
const hits = new Map<string, number[]>();
// only names the on-device engine can produce reach the prompt (free text would turn this into a general AI proxy)
const CATEGORY_KEYS = new Set<string>(["textureUniformity", "wrinkleVisibility", "poreVisibility", "toneUniformity", "pigmentVisibility", "rednessVisibility", "eyeAreaCondition", "cheekTexture", "jawlineTexture", "overallCondition"] satisfies (keyof CategoryScores)[]);
const METRIC_KEYS = new Set<string>(Object.keys(HIGHER_IS_BETTER)), ZONE_KEYS = new Set<string>(Object.keys(ZONE_INDEX)), ROUTINE_KEYS = new Set<string>(Object.keys(ROUTINES));
// shortcut: per-instance counters (memory), so the real cap is DAILY_CAP x running instances; move to the DB if that matters
const DAILY_CAP = Number(process.env.AI_INSIGHT_DAILY_CAP) || 300;
let day = "", dayCount = 0;

/**
 * Gemini 해설 (선택 기능). 조건: 관리자 설정 enabled + 유료 등급 확인 + 서버 키 + 요청의 명시적 동의.
 * 이미지는 Gemini 로 전달만 하고 저장·로그하지 않는다.
 */
export async function POST(req: Request) {
  const cfg = await loadConfig().catch(() => null);
  if (!cfg?.aiInsight.enabled || !cfg.aiInsight.paidTierConfirmed || !geminiConfigured()) return NextResponse.json({ error: "disabled" }, { status: 503 });
  const text = await req.text();
  if (text.length > MAX_BODY) return NextResponse.json({ error: "too_large" }, { status: 413 });
  let body: AiInsightRequest;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  if (body?.consent !== true) return NextResponse.json({ error: "consent_required" }, { status: 400 });
  if (typeof body.imageBase64 !== "string" || !/^[A-Za-z0-9+/=]{2000,}$/.test(body.imageBase64) || !body.imageBase64.startsWith("/9j/")) return NextResponse.json({ error: "bad_image" }, { status: 400 });
  if (!body.indices || typeof body.indices !== "object") return NextResponse.json({ error: "bad_request" }, { status: 400 });
  // IP 당 분당 4회 (프로세스 메모리 기준). 세션 id 는 클라이언트가 정하므로 키에 넣지 않는다.
  const who = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now(), today = new Date(now).toISOString().slice(0, 10);
  if (today !== day) { day = today; dayCount = 0; }
  if (dayCount >= DAILY_CAP) return NextResponse.json({ error: "daily_limit" }, { status: 429 });
  const recent = (hits.get(who) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 4) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  hits.set(who, [...recent, now]); dayCount++;
  if (hits.size > 5000) hits.clear();
  try {
    const insight = await generateInsight({
      consent: true,
      locale: /^[a-z]{2}(-[A-Z]{2})?$/.test(String(body.locale)) ? String(body.locale) : "ko",
      sid: "",
      imageBase64: body.imageBase64,
      indices: {
        categories: Object.fromEntries(Object.entries(body.indices.categories ?? {}).filter(([k, v]) => CATEGORY_KEYS.has(k) && (v === null || typeof v === "number")).slice(0, 12)),
        topConcerns: (Array.isArray(body.indices.topConcerns) ? body.indices.topConcerns : []).filter((c) => METRIC_KEYS.has(String(c?.metric)) && ZONE_KEYS.has(String(c?.zone))).slice(0, 5).map((c) => ({ metric: String(c.metric), zone: String(c.zone), severity: Number(c.severity) || 0 })),
        zones: (Array.isArray(body.indices.zones) ? body.indices.zones : []).filter((z) => ZONE_KEYS.has(String(z?.zone))).slice(0, 14).map((z) => ({ zone: String(z.zone), conditionIndex: typeof z.conditionIndex === "number" ? z.conditionIndex : null })),
      },
      routines: (Array.isArray(body.routines) ? body.routines : []).map(String).filter((r) => ROUTINE_KEYS.has(r)).slice(0, 3),
    });
    return NextResponse.json({ insight }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const err = e instanceof GeminiError ? e : new GeminiError("upstream");
    return NextResponse.json({ error: err.code }, { status: err.status });
  }
}
