/** 장비 강화 · 길드 · 월드 보스 화면 */
import { useEffect, useState } from "react";
import {
  BOSS_MIN_LEVEL, CLASSES, ENHANCE_STAT_BONUS, GUILD_CREATE_GOLD, GUILD_GOLD_PER_EXP, GUILD_MIN_LEVEL, ITEMS, MAX_ENHANCE, WORLD_BOSS_MAP,
  enhanceCost, enhanceRate, type EquipDef, type Rarity,
} from "../../../shared/data";
import { bossDps, enhancedStats } from "../../../shared/engine";
import { api } from "../api";
import { act, charAction, joinPresence, loadBoss, loadMe, refreshChar, setActivity, toast, useGame, type BossView } from "../store";
import { Bar, ItemIcon, RarityName, dur, fmt, statLine } from "./common";

// ───────────────────────── 강화 ─────────────────────────
export function EnhanceDialog() {
  const uid = useGame((s) => s.enhanceUid);
  const ch = useGame((s) => s.ch);
  const busy = useGame((s) => s.busy);
  const [fx, setFx] = useState<"ok" | "fail" | null>(null);
  if (!uid || !ch) return null;
  const it = ch.items.find((i) => i.uid === uid);
  const close = () => { useGame.setState({ enhanceUid: null }); setFx(null); };
  if (!it) return null;
  const def = ITEMS[it.itemId] as EquipDef;
  const maxed = it.enhance >= MAX_ENHANCE;
  const cost = maxed ? null : enhanceCost(def.tier, it.enhance);
  const rate = maxed ? 0 : enhanceRate(it.enhance, it.enhanceFails);
  const have = (id: string) => ch.materials[id] ?? 0;
  const enough = !!cost && ch.gold >= cost.gold && have(cost.bar) >= cost.bars && have("boss_core") >= cost.cores;
  const go = async () => {
    const r = await charAction("/enhance", { itemUid: uid });
    if (!r) return;
    setFx(r.success ? "ok" : "fail");
    toast(r.success ? `강화 성공! +${r.level}` : "강화 실패 — 장비는 그대로이며 다음 성공률이 오릅니다", r.success ? "ok" : "err");
    setTimeout(() => setFx(null), 900);
  };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={close}>
      <div className={`panel pop w-full max-w-sm p-5 ${fx === "ok" ? "ring-2 ring-gold-400" : fx === "fail" ? "ring-2 ring-red-500" : ""}`} onClick={(e) => e.stopPropagation()} data-testid="enhance">
        <div className="panel-title text-lg text-center">장비 강화</div>
        <div className="flex items-center gap-3 mt-4">
          <div className={fx === "ok" ? "animate-bounce" : fx === "fail" ? "animate-pulse" : ""}><ItemIcon itemId={it.itemId} rarity={it.rarity as Rarity} size={56} /></div>
          <div className="min-w-0">
            <RarityName itemId={it.itemId} rarity={it.rarity as Rarity} enhance={it.enhance} />
            <div className="text-xs text-white/60">{statLine(enhancedStats(it.stats, it.enhance))}</div>
            {!maxed && <div className="text-xs text-green-300">다음 단계: {statLine(enhancedStats(it.stats, it.enhance + 1))}</div>}
          </div>
        </div>
        {maxed ? (
          <div className="text-center text-gold-300 font-bold mt-5">최대 강화 단계(+{MAX_ENHANCE})입니다</div>
        ) : (
          <>
            <div className="mt-4 rounded-lg bg-ink-800 p-3 text-sm space-y-1">
              <div className="flex justify-between"><span className="text-white/60">성공 확률</span><b className="text-gold-300">{Math.round(rate * 100)}%{it.enhanceFails > 0 && <span className="text-xs text-green-300"> (실패 보너스 +{it.enhanceFails * 5}%p)</span>}</b></div>
              <Need label="골드" have={ch.gold} need={cost!.gold} />
              <Need label={ITEMS[cost!.bar].name} have={have(cost!.bar)} need={cost!.bars} />
              {cost!.cores > 0 && <Need label={ITEMS.boss_core.name} have={have("boss_core")} need={cost!.cores} />}
            </div>
            <p className="text-[11px] text-white/45 mt-2">실패해도 장비가 사라지거나 단계가 내려가지 않습니다. 단계당 능력치 +{ENHANCE_STAT_BONUS * 100}% (최소 +1). +7 부터는 월드 보스 전리품 「거신의 핵」이 필요합니다.</p>
            <button className="btn btn-gold w-full mt-4" disabled={!enough || busy} onClick={go} data-testid="enhance-go">+{it.enhance + 1} 강화하기</button>
          </>
        )}
        <button className="btn btn-dark w-full mt-2" onClick={close}>닫기</button>
      </div>
    </div>
  );
}

function Need({ label, have, need }: { label: string; have: number; need: number }) {
  return <div className="flex justify-between"><span className="text-white/60">{label}</span><b className={have >= need ? "" : "text-red-400"}>{fmt(have)} / {fmt(need)}</b></div>;
}

// ───────────────────────── 길드 ─────────────────────────
interface GuildMember { id: string; name: string; classId: string; level: number; power: number; role: "leader" | "officer" | "member"; contribution: number; activity: string | null }
interface GuildInfo { id: string; name: string; notice: string; level: number; exp: number; expToNext: number; bonus: number; memberLimit: number; myRole: GuildMember["role"]; members: GuildMember[] }
interface GuildState { guild: GuildInfo | null; cooldownUntil: string | null }
interface GuildRow { id: string; name: string; level: number; leader: string; notice: string; members: number; memberLimit: number }
const ROLE_NAME = { leader: "길드장", officer: "부길드장", member: "길드원" };

export function GuildPanel() {
  const ch = useGame((s) => s.ch)!;
  const [st, setSt] = useState<GuildState | null>(null);
  const [list, setList] = useState<GuildRow[]>([]);
  const [q, setQ] = useState("");
  const [name, setName] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [donation, setDonation] = useState(1000);

  const reload = async () => {
    const r = await act(() => api<GuildState>("GET", `/characters/${ch.id}/guild`));
    if (r) setSt(r);
    if (r && !r.guild) { const l = await act(() => api<{ guilds: GuildRow[] }>("GET", `/guilds?q=${encodeURIComponent(q)}`)); if (l) setList(l.guilds); }
  };
  useEffect(() => { reload(); }, [ch.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (path: string, body?: unknown, ok?: string) => {
    const r = await charAction(`/guild/${path}`, body, ok);
    if (r) {
      setSt({ guild: r.guild, cooldownUntil: r.cooldownUntil });
      joinPresence(ch.id); // 길드 채팅 채널 갱신
      if (!r.guild) reload();
      refreshChar(); // 골드 변화 반영
    }
    return r;
  };

  if (!st) return <div className="text-white/50 text-sm">불러오는 중…</div>;
  const g = st.guild;

  if (!g) {
    return (
      <div className="space-y-4">
        {st.cooldownUntil && <div className="text-xs text-red-300">길드를 떠난 뒤 {new Date(st.cooldownUntil).toLocaleTimeString("ko-KR")} 까지는 가입 · 창설할 수 없습니다.</div>}
        <div className="rounded-lg bg-ink-800 p-3">
          <div className="font-bold">길드 창설</div>
          <p className="text-xs text-white/50 mt-1">Lv.{GUILD_MIN_LEVEL} 이상 · {fmt(GUILD_CREATE_GOLD)} 골드. 길드 레벨 1당 길드원의 방치 사냥 · 채집 경험치와 골드 +1%.</p>
          <div className="flex gap-2 mt-2">
            <input className="flex-1 rounded-lg bg-ink-900 border border-white/10 px-2 text-sm" value={name} onChange={(e) => setName(e.target.value)} maxLength={12} placeholder="길드 이름 (2~12자)" data-testid="guild-name" />
            <button className="btn btn-gold text-sm" disabled={ch.level < GUILD_MIN_LEVEL || name.trim().length < 2} onClick={() => run("create", { name }, "길드를 만들었습니다")} data-testid="guild-create">창설</button>
          </div>
        </div>
        <div>
          <div className="flex items-center gap-2 mb-2">
            <div className="font-bold flex-1">길드 찾기</div>
            <input className="rounded-lg bg-ink-900 border border-white/10 px-2 py-1 text-sm w-36" value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름 검색" />
            <button className="btn btn-dark text-xs" onClick={reload}>검색</button>
          </div>
          {list.length === 0 && <p className="text-sm text-white/40">아직 길드가 없습니다. 첫 길드를 만들어 보세요.</p>}
          <div className="space-y-2">
            {list.map((x) => (
              <div key={x.id} className="flex items-center gap-3 rounded-lg bg-ink-800 p-2">
                <div className="w-10 h-10 rounded-lg grid place-items-center bg-gold-500/20 text-gold-300 font-extrabold">{x.level}</div>
                <div className="flex-1 min-w-0">
                  <div className="font-bold truncate">{x.name}</div>
                  <div className="text-[11px] text-white/50 truncate">길드장 {x.leader} · {x.members}/{x.memberLimit}명{x.notice ? ` · ${x.notice}` : ""}</div>
                </div>
                <button className="btn btn-blue text-xs" disabled={x.members >= x.memberLimit} onClick={() => run("join", { guildId: x.id }, `${x.name} 에 가입했습니다`)}>가입</button>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const staff = g.myRole !== "member";
  return (
    <div className="space-y-4" data-testid="guild-view">
      <div className="flex items-center gap-3">
        <div className="w-14 h-14 rounded-xl grid place-items-center bg-gradient-to-b from-gold-400 to-gold-600 text-ink-900 text-2xl font-extrabold">{g.level}</div>
        <div className="flex-1 min-w-0">
          <div className="text-xl font-extrabold truncate">{g.name}</div>
          <div className="text-xs text-white/60">{ROLE_NAME[g.myRole]} · 길드원 {g.members.length}/{g.memberLimit} · 보너스 경험치 · 골드 <b className="text-green-300">+{Math.round(g.bonus * 100)}%</b></div>
          <Bar value={g.exp} max={g.expToNext} color="linear-gradient(90deg,#f7c75b,#ffe9a8)" />
          <div className="text-[10px] text-white/40 mt-0.5">길드 경험치 {fmt(g.exp)} / {fmt(g.expToNext)} — 길드원의 처치 · 채집 · 보스 피해 · 기부로 오릅니다</div>
        </div>
      </div>

      <div className="rounded-lg bg-ink-800 p-3">
        <div className="flex justify-between items-center"><div className="text-xs text-white/50">길드 공지</div>{staff && notice === null && <button className="text-xs text-aether-300" onClick={() => setNotice(g.notice)}>수정</button>}</div>
        {notice === null ? <div className="text-sm whitespace-pre-wrap mt-1">{g.notice || <span className="text-white/30">공지가 없습니다</span>}</div> : (
          <div className="mt-1">
            <textarea className="w-full rounded bg-ink-900 border border-white/10 p-2 text-sm" rows={3} maxLength={200} value={notice} onChange={(e) => setNotice(e.target.value)} />
            <div className="flex gap-2 justify-end"><button className="btn btn-dark text-xs" onClick={() => setNotice(null)}>취소</button><button className="btn btn-gold text-xs" onClick={async () => { if (await run("notice", { text: notice })) setNotice(null); }}>저장</button></div>
          </div>
        )}
      </div>

      <div className="rounded-lg bg-ink-800 p-3 flex items-center gap-2">
        <div className="flex-1 text-sm">골드 기부 <span className="text-[11px] text-white/50">({GUILD_GOLD_PER_EXP}골드 = 길드 경험치 1)</span></div>
        <input type="number" min={GUILD_GOLD_PER_EXP} step={100} className="w-28 rounded bg-ink-900 border border-white/10 px-2 py-1 text-sm" value={donation} onChange={(e) => setDonation(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
        <button className="btn btn-gold text-xs" disabled={donation < GUILD_GOLD_PER_EXP || donation > ch.gold} onClick={() => run("donate", { gold: donation }, `${fmt(donation)} 골드를 기부했습니다`)}>기부</button>
      </div>

      <div>
        <div className="font-bold mb-2">길드원</div>
        <div className="space-y-1">
          {g.members.map((m) => (
            <div key={m.id} className="flex items-center gap-2 rounded-lg bg-ink-800 px-2 py-1.5 text-sm">
              <span className="w-2 h-2 rounded-full" style={{ background: `#${CLASSES[m.classId as keyof typeof CLASSES]?.color.toString(16).padStart(6, "0")}` }} />
              <b className="truncate">{m.name}</b>
              <span className="tag bg-white/10 text-white/70">{ROLE_NAME[m.role]}</span>
              <span className="text-[11px] text-white/40">Lv.{m.level} · 전투력 {fmt(m.power)}</span>
              <span className="ml-auto text-[11px] text-gold-300">기여 {fmt(m.contribution)}</span>
              {g.myRole === "leader" && m.id !== ch.id && (
                <select className="bg-ink-900 text-[11px] rounded border border-white/10" value="" onChange={(e) => {
                  const v = e.target.value;
                  if (v === "kick") { if (confirm(`${m.name} 님을 추방할까요?`)) run("kick", { characterId: m.id }, "추방했습니다"); }
                  else if (v === "leader") { if (confirm(`${m.name} 님에게 길드장을 넘길까요?`)) run("role", { characterId: m.id, role: "leader" }, "길드장을 넘겼습니다"); }
                  else if (v) run("role", { characterId: m.id, role: v }, "직위를 바꿨습니다");
                }}>
                  <option value="">관리</option>
                  {m.role !== "officer" && <option value="officer">부길드장 임명</option>}
                  {m.role === "officer" && <option value="member">부길드장 해제</option>}
                  <option value="leader">길드장 위임</option>
                  <option value="kick">추방</option>
                </select>
              )}
              {g.myRole === "officer" && m.role === "member" && <button className="text-[11px] text-red-300" onClick={() => { if (confirm(`${m.name} 님을 추방할까요?`)) run("kick", { characterId: m.id }, "추방했습니다"); }}>추방</button>}
            </div>
          ))}
        </div>
      </div>
      <button className="btn btn-dark text-xs" onClick={() => { if (confirm(g.myRole === "leader" && g.members.length === 1 ? "길드를 해산할까요?" : "길드를 떠날까요? 1시간 동안 다른 길드에 가입할 수 없습니다.")) run("leave", undefined, "길드를 떠났습니다"); }}>길드 탈퇴</button>
    </div>
  );
}

// ───────────────────────── 월드 보스 ─────────────────────────
export function BossPanel() {
  const ch = useGame((s) => s.ch)!;
  const v = useGame((s) => s.boss);
  const [, setTick] = useState(0);
  useEffect(() => {
    loadBoss();
    const a = setInterval(() => loadBoss(), 10_000);
    const b = setInterval(() => setTick((t) => t + 1), 1000);
    return () => { clearInterval(a); clearInterval(b); };
  }, []);
  if (!v) return <div className="text-white/50 text-sm">불러오는 중…</div>;
  const fighting = ch.activity?.type === "boss";
  const b = v.boss;
  const def = b ? WORLD_BOSS_MAP[b.bossId] : null;
  const dps = b ? bossDps(ch.derived, b.def) : 0;
  const claim = async () => {
    const r = await charAction("/boss/claim", undefined);
    if (r) {
      toast(`보상: 골드 ${fmt(r.gold)} · 경험치 ${fmt(r.exp)} · 거신의 핵 ${r.cores}${r.gear.length ? ` · 장비 ${r.gear.length}` : ""}${r.gp ? ` · ${r.gp} GP` : ""}`);
      loadBoss();
      loadMe().catch(() => {}); // GP 잔액 갱신
    }
  };
  return (
    <div className="space-y-4" data-testid="boss-view">
      {ch.bossRewardsPending > 0 && (
        <button className="btn btn-gold w-full animate-pulse" onClick={claim} data-testid="boss-claim">처치 보상 받기 ({ch.bossRewardsPending})</button>
      )}
      {b && def ? (
        <div className="rounded-xl p-4 border border-white/10" style={{ background: `radial-gradient(circle at 50% 0%, #${def.color.toString(16).padStart(6, "0")}44, #121522 70%)` }}>
          <div className="flex items-end justify-between">
            <div><div className="text-xs text-white/50">Lv.{def.level} 월드 보스</div><div className="text-2xl font-extrabold">{def.name}</div></div>
            <div className="text-right text-xs text-white/60">참여 {v.participants}명<br />등장 {dur((Date.parse(v.serverNow) - Date.parse(b.spawnedAt)) / 1000)} 전</div>
          </div>
          <div className="mt-3"><Bar value={b.hp} max={b.maxHp} color="linear-gradient(90deg,#c0392b,#ff6b5a)" /></div>
          <div className="text-xs text-white/70 mt-1 text-right">{fmt(b.hp)} / {fmt(b.maxHp)} ({((b.hp / b.maxHp) * 100).toFixed(1)}%)</div>
          <div className="grid grid-cols-2 gap-2 mt-3 text-sm">
            <div className="rounded-lg bg-black/30 p-2"><div className="text-[11px] text-white/50">내 누적 피해</div><b className="text-gold-300">{fmt(v.mine.damage)}</b></div>
            <div className="rounded-lg bg-black/30 p-2"><div className="text-[11px] text-white/50">예상 초당 피해</div><b>{fmt(dps)}</b></div>
          </div>
          {ch.level < BOSS_MIN_LEVEL ? <div className="text-sm text-red-300 mt-3">Lv.{BOSS_MIN_LEVEL} 부터 참여할 수 있습니다.</div> : fighting ? (
            <div className="text-sm text-green-300 mt-3">⚔️ 공격 중 — 접속하지 않아도 피해가 쌓이고, 1분마다 · 다시 접속할 때 반영됩니다.</div>
          ) : (
            <button className="btn btn-gold w-full mt-3" onClick={() => setActivity({ type: "boss" })} data-testid="boss-join">보스 공격하러 가기</button>
          )}
        </div>
      ) : (
        <div className="rounded-xl p-4 bg-ink-800 text-center">
          <div className="text-lg font-bold">{v.enabled ? "다음 보스를 기다리는 중" : "월드 보스가 쉬고 있습니다"}</div>
          {v.respawnAt && <div className="text-sm text-gold-300 mt-1">{dur((Date.parse(v.respawnAt) - Date.now()) / 1000)} 뒤 등장</div>}
          {v.lastKill && <div className="text-xs text-white/50 mt-2">지난 보스 「{v.lastKill.name}」 — {v.lastKill.killer ?? "?"} 님이 마지막 일격</div>}
          {fighting && <div className="text-xs text-white/50 mt-2">전장에서 대기 중입니다. 보스가 등장한 뒤의 시간만 피해로 인정됩니다.</div>}
          {!fighting && ch.level >= BOSS_MIN_LEVEL && <button className="btn btn-dark mt-3" onClick={() => setActivity({ type: "boss" })}>전장에서 대기하기</button>}
        </div>
      )}
      <div>
        <div className="font-bold mb-2">피해 순위</div>
        {v.top.length === 0 && <p className="text-sm text-white/40">아직 기록이 없습니다.</p>}
        {v.top.map((r, i) => (
          <div key={r.name} className="flex items-center gap-2 text-sm py-1 border-b border-white/5">
            <b className={`w-6 text-center ${i < 3 ? "text-gold-300" : "text-white/50"}`}>{i + 1}</b>
            <span className="flex-1 truncate">{r.name}</span>
            <span className="text-white/70">{fmt(r.damage)}</span>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-white/40">처치되면 피해 순위에 따라 골드 · 경험치 · 거신의 핵(+7 이상 강화 재료) · 장비를 받습니다. 참여만 해도 기본 보상의 20%, 1위는 장비 확정. 피해량은 서버가 능력치로 계산합니다.</p>
    </div>
  );
}

export type { BossView };
