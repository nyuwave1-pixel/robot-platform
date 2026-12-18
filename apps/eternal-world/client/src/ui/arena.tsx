/** 아레나 (비동기 PvP) 화면. 대결 결과는 서버가 계산한 기록을 순서대로 재생한다. */
import { useEffect, useMemo, useState } from "react";
import { ARENA_MIN_LEVEL, ARENA_SAME_TARGET_PER_DAY, CLASSES, ClassId, arenaGold } from "../../../shared/data";
import { api } from "../api";
import { act, useGame } from "../store";
import type { arenaInfo, arenaRanking, challenge } from "../../../server/arena";
import { Bar, Pix, fmt } from "./common";

type Info = Awaited<ReturnType<typeof arenaInfo>>;
type Battle = Awaited<ReturnType<typeof challenge>>;
type Ranking = Awaited<ReturnType<typeof arenaRanking>>;

const className = (id: string) => CLASSES[id as ClassId]?.name ?? id;

export function ArenaPanel() {
  const ch = useGame((s) => s.ch)!;
  const [info, setInfo] = useState<Info | null>(null);
  const [battle, setBattle] = useState<Battle | null>(null);
  const [rank, setRank] = useState<Ranking | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => api<Info>("GET", `/characters/${ch.id}/arena`).then(setInfo).catch(() => {});
  useEffect(() => { load(); api<Ranking>("GET", "/arena/ranking").then(setRank).catch(() => {}); }, [ch.id]);

  const fight = async (targetId: string) => {
    setBusy(true);
    const r = await act(() => api<Battle>("POST", `/characters/${ch.id}/arena/challenge`, { targetId }));
    setBusy(false);
    if (!r) return;
    useGame.setState({ ch: r.character });
    setBattle(r);
    load();
    api<Ranking>("GET", "/arena/ranking").then(setRank).catch(() => {});
  };

  if (battle) return <BattleView b={battle} onBack={() => setBattle(null)} />;
  const locked = ch.level < ARENA_MIN_LEVEL;
  return (
    <div className="space-y-3" data-testid="arena-view">
      <div className="flex items-center gap-3 rounded-xl bg-ink-800 px-4 py-3">
        <div className="text-3xl">{info ? <Pix name={`tier_${info.tier.id}`} alt={info.tier.name} emoji={info.tier.icon} size={36} /> : "⚔️"}</div>
        <div className="flex-1">
          <div className="text-[11px] text-white/50">{info?.tier.name ?? "…"} · {info ? `${info.wins}승 ${info.losses}패` : ""}</div>
          <b className="text-xl text-gold-300" data-testid="arena-rating">{info?.rating ?? "…"}</b> <span className="text-xs text-white/45">점</span>
        </div>
        <div className="text-right">
          <div className="text-[11px] text-white/50">오늘 남은 도전</div>
          <b className="text-xl" data-testid="arena-left">{info ? `${info.left} / ${info.entriesPerDay}` : "…"}</b>
        </div>
      </div>
      <p className="text-[11px] text-white/45">
        상대 캐릭터의 지금 능력치 · 스킬 · 펫으로 서버가 대결을 계산합니다(상대가 접속하지 않아도 됨, 물약 없음). 이기면 레이팅이 오르고 골드
        {` ${fmt(arenaGold(ch.level, true))}`}, 져도 {fmt(arenaGold(ch.level, false))} 골드. 같은 상대는 하루 {ARENA_SAME_TARGET_PER_DAY}번까지.
      </p>
      {locked ? (
        <div className="text-center text-sm text-white/50 py-6">Lv.{ARENA_MIN_LEVEL} 부터 참가할 수 있습니다.</div>
      ) : (
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <b className="text-sm">상대 찾기</b>
            <button className="btn btn-dark text-xs" onClick={load} data-testid="arena-refresh">🔄 다른 상대</button>
          </div>
          {info && info.opponents.length === 0 && <div className="text-xs text-white/45 py-3 text-center">지금 도전할 수 있는 상대가 없습니다.</div>}
          <div className="space-y-1.5">
            {info?.opponents.map((o) => {
              const diff = o.power - ch.derived.power;
              return (
                <div key={o.id} className="flex items-center gap-3 rounded-xl border border-white/10 bg-ink-800 px-3 py-2" data-testid="arena-opponent">
                  <Pix name={`tier_${o.tier.id}`} alt={o.tier.name} emoji={o.tier.icon} size={28} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5"><b className="truncate">{o.name}</b><span className="text-xs text-white/50">Lv.{o.level} {className(o.classId)}</span></div>
                    <div className="text-xs text-white/60">레이팅 {o.rating} · 전투력 {fmt(o.power)}
                      <span className={diff > 0 ? "text-red-300" : "text-green-300"}> ({diff > 0 ? "+" : ""}{fmt(diff)})</span>
                    </div>
                  </div>
                  <button className="btn btn-gold text-sm" disabled={busy || !info || info.left <= 0} onClick={() => fight(o.id)} data-testid={`arena-challenge-${o.id}`}>도전</button>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {info && info.recent.length > 0 && (
        <div data-testid="arena-recent">
          <div className="font-bold text-sm mb-1">최근 대결</div>
          {info.recent.map((r) => (
            <div key={r.id} className="flex text-xs py-1 border-b border-white/5 gap-2">
              <span className="w-10 text-white/50">{r.attack ? "도전" : "방어"}</span>
              <span className="flex-1 truncate">{r.opponent}</span>
              <span className={r.win ? "text-green-300" : "text-red-300"}>{r.win ? "승" : "패"}</span>
              <span className={`w-10 text-right ${r.delta >= 0 ? "text-green-300" : "text-red-300"}`}>{r.delta >= 0 ? "+" : ""}{r.delta}</span>
            </div>
          ))}
        </div>
      )}
      {rank && rank.ranking.length > 0 && (
        <div data-testid="arena-rank">
          <div className="font-bold text-sm mb-1">아레나 순위</div>
          {rank.ranking.map((r, i) => (
            <div key={r.id} className={`flex text-xs py-1 border-b border-white/5 gap-2 ${r.id === ch.id ? "text-gold-300" : ""}`}>
              <span className="w-6 text-white/50">{i + 1}</span>
              <Pix name={`tier_${r.tier.id}`} alt={r.tier.name} emoji={r.tier.icon} size={16} />
              <span className="flex-1 truncate">{r.name} <span className="text-white/40">Lv.{r.level} {className(r.classId)}</span></span>
              <span className="text-white/50">{r.wins}승 {r.losses}패</span>
              <b className="w-12 text-right">{r.rating}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function BattleView({ b, onBack }: { b: Battle; onBack: () => void }) {
  const ev = b.duel.events;
  const [i, setI] = useState(0);
  useEffect(() => {
    setI(0);
    const step = Math.max(60, Math.min(260, 6000 / Math.max(1, ev.length)));
    const t = setInterval(() => setI((n) => (n >= ev.length ? n : n + 1)), step);
    return () => clearInterval(t);
  }, [b.battleId]);
  const done = i >= ev.length;
  const hp = done ? b.duel.hp : i === 0 ? b.duel.maxHp : ev[i - 1].hp;
  const lines = useMemo(() => ev.slice(Math.max(0, i - 6), i).reverse(), [i, ev]);
  const side = (s: 0 | 1) => (s === 0 ? b.me : b.opponent);
  return (
    <div className="space-y-3" data-testid="arena-battle">
      <div className="grid grid-cols-2 gap-2">
        {([0, 1] as const).map((s) => {
          const p = side(s);
          // 방금 이 쪽에 일어난 일: 맞음(평타 · 스킬) 또는 회복
          const e = !done && i > 0 ? ev[i - 1] : null;
          const hitHere = e && e.kind !== "heal" && e.side !== s ? e : null;
          const healHere = e && e.kind === "heal" && e.side === s ? e : null;
          return (
            <div key={hitHere ? `${s}-${i}` : s} className={`relative rounded-xl p-3 border ${hitHere ? "fx-shake" : ""} ${done && b.duel.winner === s ? "border-gold-400/70 bg-gold-500/10" : "border-white/10 bg-ink-800"}`}>
              {hitHere && <div className="fx-flash" style={{ background: hitHere.kind === "strike" ? "radial-gradient(circle, rgba(255,140,60,.55), rgba(255,80,40,0) 70%)" : "radial-gradient(circle, rgba(255,255,255,.35), rgba(255,255,255,0) 70%)" }} />}
              {hitHere && <div className={`fx-rise ${hitHere.kind === "strike" ? "text-orange-300 text-2xl" : "text-white text-lg"}`}>{fmt(hitHere.value)}{hitHere.kind === "strike" ? "!!" : ""}</div>}
              {healHere && <div key={`h-${i}`} className="fx-rise text-green-300 text-lg">+{fmt(healHere.value)}</div>}
              <div className="text-[11px] text-white/50">{s === 0 ? "나" : "상대"}</div>
              <b className="block truncate">{p.name}</b>
              <div className="text-xs text-white/55">Lv.{p.level} {className(p.classId)} · 전투력 {fmt(p.power)}</div>
              <div className="mt-2"><Bar value={hp[s]} max={b.duel.maxHp[s]} color="linear-gradient(90deg,#c0392b,#ff6b5a)" /></div>
              <div className="text-[11px] text-white/50 mt-0.5">{fmt(hp[s])} / {fmt(b.duel.maxHp[s])}</div>
            </div>
          );
        })}
      </div>
      <div className="rounded-xl bg-black/30 px-3 py-2 h-36 overflow-hidden text-xs space-y-0.5">
        {lines.map((e, k) => (
          <div key={`${e.t}-${k}`} className={k === 0 ? "pop" : "opacity-70"}>
            <span className="text-white/40 mr-1">{e.t.toFixed(1)}초</span>
            {e.kind === "heal"
              ? <span className="text-green-300">{side(e.side).name} 회복 +{fmt(e.value)}</span>
              : <span className={e.kind === "strike" ? "text-orange-300 font-bold" : ""}>{side(e.side).name} {e.kind === "strike" ? "스킬 공격" : "공격"} {fmt(e.value)}</span>}
          </div>
        ))}
        {i === 0 && <div className="text-white/40">대결 시작…</div>}
      </div>
      {done && (
        <div className="pop text-center rounded-xl border border-white/10 bg-ink-800 py-3" data-testid="arena-result">
          <div className={`text-2xl font-extrabold ${b.win ? "text-gold-300" : "text-red-300"}`}>{b.win ? "🏆 승리!" : "패배"}</div>
          <div className="text-sm text-white/70 mt-1">
            레이팅 {b.rating} (<span className={b.delta >= 0 ? "text-green-300" : "text-red-300"}>{b.delta >= 0 ? "+" : ""}{b.delta}</span>) · 골드 +{fmt(b.gold)}
            {b.duel.timeout && <span className="text-white/45"> · 시간 초과 (남은 체력 비율로 판정)</span>}
          </div>
          <div className="text-[11px] text-white/45 mt-0.5">{b.duel.seconds.toFixed(1)}초 · 남은 도전 {b.entriesLeft}회</div>
        </div>
      )}
      <div className="flex gap-2">
        {!done && <button className="btn btn-dark flex-1" onClick={() => setI(ev.length)} data-testid="arena-skip">결과 바로 보기</button>}
        <button className="btn btn-gold flex-1" onClick={onBack} data-testid="arena-back">돌아가기</button>
      </div>
    </div>
  );
}
