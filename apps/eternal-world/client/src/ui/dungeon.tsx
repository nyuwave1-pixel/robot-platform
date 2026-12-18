/** 던전 · 펫 화면. 결과는 모두 서버가 계산한 값을 보여 준다. */
import { useEffect, useState } from "react";
import {
  DUNGEONS, DUNGEON_MAP, ITEMS, PETS, PET_BONUS_NAMES, PET_LIMIT, PET_MAP, PET_MAX_LEVEL, dungeonMonster, petBonusValue, petFoodValue,
} from "../../../shared/data";
import { api } from "../api";
import { act, charAction, toast, useGame } from "../store";
import type { dungeonInfo, enterDungeon } from "../../../server/dungeon";
import { Bar, Pix, RarityName, fmt } from "./common";

type Info = Awaited<ReturnType<typeof dungeonInfo>>;
type Run = Awaited<ReturnType<typeof enterDungeon>>;

const pct = (v: number) => `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`;
export const petBonusText = (species: string, level: number) => {
  const d = PET_MAP[species];
  return d ? `${PET_BONUS_NAMES[d.bonus]} +${d.bonus === "crit" ? `${(petBonusValue(d.bonus, level) * 100).toFixed(1)}%p` : pct(petBonusValue(d.bonus, level))}` : "";
};

// ───────────────────────── 던전 ─────────────────────────
export function DungeonPanel() {
  const ch = useGame((s) => s.ch)!;
  const [info, setInfo] = useState<Info | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const load = () => api<Info>("GET", `/characters/${ch.id}/dungeons`).then(setInfo).catch(() => {});
  useEffect(() => { load(); }, [ch.id]);

  const enter = async (id: string) => {
    const r = await act(() => api<Run>("POST", `/characters/${ch.id}/dungeons/${id}/enter`));
    if (!r) return;
    useGame.setState({ ch: r.character });
    setRun(r);
    load();
  };

  if (run) return <RunView run={run} maxHp={ch.derived.maxHp} onBack={() => setRun(null)} onRetry={info && info.left > 0 ? () => enter(run.dungeonId) : undefined} />;
  return (
    <div className="space-y-3" data-testid="dungeon-view">
      <div className="flex items-center justify-between rounded-xl bg-ink-800 px-4 py-3">
        <div><div className="text-[11px] text-white/50">오늘 남은 입장</div><b className="text-xl text-gold-300" data-testid="dungeon-left">{info ? `${info.left} / ${info.entriesPerDay}` : "…"}</b></div>
        <div className="text-right"><div className="text-[11px] text-white/50">내 전투력</div><b className="text-xl">{fmt(ch.derived.power)}</b></div>
      </div>
      <p className="text-[11px] text-white/45">5단계를 연달아 싸웁니다. 체력은 이어지고 단계마다 25% 회복, 물약은 가방에서 자동으로 씁니다. 지면 그때까지 깬 단계 보상만 받습니다. 완주하면 장비 1개, 25% 확률(첫 완주는 확정)로 신비한 알.</p>
      {DUNGEONS.map((d) => {
        const boss = dungeonMonster(d, d.stages.length - 1);
        const clears = info?.clears[d.id] ?? 0;
        const locked = ch.level < d.reqLevel;
        return (
          <div key={d.id} className={`rounded-xl p-3 border border-white/10 ${locked ? "opacity-55" : ""}`}
            style={{ background: `linear-gradient(100deg, #${d.color.toString(16).padStart(6, "0")}33, #121522 65%)` }}>
            <div className="flex items-start gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2"><b className="text-base">{d.name}</b>{clears > 0 && <span className="text-[10px] rounded bg-green-500/20 text-green-300 px-1.5 py-0.5">완주 {clears}회</span>}</div>
                <div className="text-xs text-white/55">{d.desc}</div>
                <div className="text-xs text-white/70 mt-1">입장 Lv.{d.reqLevel} · 권장 Lv.{d.reqLevel + 3}</div>
                <div className="text-xs text-white/70">보스 <span className="whitespace-nowrap">「{boss.name}」</span> HP {fmt(boss.hp)}</div>
                <div className="text-[11px] text-white/45 mt-0.5">전리품: <Pix name={`item_${d.part}`} alt="" emoji={ITEMS[d.part]?.icon} size={16} /> {ITEMS[d.part]?.name} · {d.tier}단계 장비{clears === 0 ? " · 🥚 첫 완주 알 확정" : ""}</div>
              </div>
              <button className="btn btn-gold text-sm shrink-0" disabled={locked || !info || info.left <= 0} onClick={() => enter(d.id)} data-testid={`dungeon-enter-${d.id}`}>
                {locked ? `Lv.${d.reqLevel}` : "입장"}
              </button>
            </div>
          </div>
        );
      })}
      {info && info.recent.length > 0 && (
        <div>
          <div className="font-bold text-sm mb-1">최근 기록</div>
          {info.recent.map((r) => (
            <div key={r.id} className="flex text-xs py-1 border-b border-white/5 gap-2">
              <span className="flex-1">{DUNGEON_MAP[r.dungeonId]?.name}</span>
              <span className={r.cleared ? "text-green-300" : "text-white/60"}>{r.cleared ? "완주" : `${r.stagesCleared}단계`}</span>
              <span className="text-white/50 w-24 text-right">경험치 {fmt(r.exp)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** 단계별 결과를 차례로 펼쳐 보여 준다 (연출만, 값은 서버 결과) */
function RunView({ run, maxHp, onBack, onRetry }: { run: Run; maxHp: number; onBack: () => void; onRetry?: () => void }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    setShown(0);
    const t = setInterval(() => setShown((n) => (n >= run.stages.length ? n : n + 1)), 550);
    return () => clearInterval(t);
  }, [run.runId]);
  const done = shown >= run.stages.length;
  const d = DUNGEON_MAP[run.dungeonId];
  return (
    <div className="space-y-3" data-testid="dungeon-result">
      <div className="text-center">
        <div className="text-xs text-white/50">{d?.name}</div>
        <div className={`text-2xl font-extrabold ${done ? (run.cleared ? "text-gold-300" : "text-red-300") : "text-white"}`}>
          {done ? (run.cleared ? "🏆 완주!" : `${run.stagesCleared}단계에서 후퇴`) : "전투 중…"}
        </div>
      </div>
      <div className="space-y-1.5">
        {run.stages.slice(0, shown).map((s) => (
          <div key={s.stage} className={`pop rounded-lg px-3 py-2 border ${s.win ? "border-green-500/30 bg-green-500/5" : "border-red-500/40 bg-red-500/10"}`}>
            <div className="flex items-center gap-2 text-sm">
              <b className="w-12 text-white/50">{s.stage === d?.stages.length ? "보스" : `${s.stage}단계`}</b>
              <span className="flex-1">{s.name}</span>
              <span className="text-xs text-white/50">{s.seconds}초</span>
              <span>{s.win ? "✅" : "❌"}</span>
            </div>
            <div className="mt-1"><Bar value={s.hpLeft} max={maxHp} color="linear-gradient(90deg,#c0392b,#ff6b5a)" /></div>
            {s.win && <div className="text-[11px] text-white/55 mt-0.5">경험치 {fmt(s.exp)} · 골드 {fmt(s.gold)} · {ITEMS[d?.part ?? ""]?.name} {s.parts}</div>}
          </div>
        ))}
      </div>
      {done && (
        <div className="pop rounded-xl bg-ink-800 p-3 text-sm space-y-1" data-testid="dungeon-rewards">
          <div className="font-bold text-gold-300">보상</div>
          <div>경험치 {fmt(run.exp)} · 골드 {fmt(run.gold + run.soldGold)}{run.levelsGained ? ` · 레벨 업 +${run.levelsGained}` : ""}</div>
          {Object.entries(run.items).map(([id, n]) => <div key={id}><Pix name={`item_${id}`} alt="" emoji={ITEMS[id]?.icon} size={16} /> {ITEMS[id]?.name} × {n}</div>)}
          {run.gear && <div>장비: <RarityName itemId={run.gear.itemId} rarity={run.gear.rarity as never} /></div>}
          {run.soldGold > 0 && <div className="text-xs text-white/50">가방이 가득 차 장비를 {fmt(run.soldGold)} 골드에 팔았습니다</div>}
          {run.egg && <div className="text-gold-300">🥚 신비한 알을 얻었습니다!{run.firstClear ? " (첫 완주 보상)" : ""} — 펫 메뉴에서 부화하세요</div>}
          {(run.potionsUsed.potion_small > 0 || run.potionsUsed.potion_large > 0) && <div className="text-xs text-white/50">사용한 물약: 작은 {run.potionsUsed.potion_small} · 큰 {run.potionsUsed.potion_large}</div>}
          <div className="text-xs text-white/50">오늘 남은 입장 {run.entriesLeft}회</div>
        </div>
      )}
      <div className="flex gap-2">
        <button className="btn btn-dark flex-1" onClick={onBack} data-testid="dungeon-back">던전 목록</button>
        {done && onRetry && <button className="btn btn-gold flex-1" onClick={onRetry}>다시 도전</button>}
      </div>
    </div>
  );
}

// ───────────────────────── 펫 ─────────────────────────
export function PetPanel() {
  const ch = useGame((s) => s.ch)!;
  const [feeding, setFeeding] = useState<string | null>(null);
  const eggs = ch.materials.pet_egg ?? 0;
  const hatch = async () => {
    const r = await charAction("/pets/hatch");
    if (r) toast(`🐣 ${PET_MAP[r.pet.species]?.name ?? "펫"} 이(가) 태어났습니다!`);
  };
  const setActive = (id: string, active: boolean) => charAction(`/pets/${id}/active`, { active }, active ? "함께 모험합니다" : "펫을 쉬게 했습니다");
  return (
    <div className="space-y-3" data-testid="pet-view">
      <div className="flex items-center gap-3 rounded-xl bg-ink-800 px-4 py-3">
        <div className="text-3xl">🥚</div>
        <div className="flex-1"><div className="text-[11px] text-white/50">신비한 알</div><b className="text-lg">{eggs}개</b> <span className="text-xs text-white/45">· 펫 {ch.pets.length}/{PET_LIMIT}</span></div>
        <button className="btn btn-gold" disabled={eggs <= 0 || ch.pets.length >= PET_LIMIT} onClick={hatch} data-testid="pet-hatch">부화하기</button>
      </div>
      <p className="text-[11px] text-white/45">알은 던전 완주 보상으로만 얻습니다(판매 · 뽑기 없음). 함께하는 펫 1마리의 보너스가 적용되고, 남는 재료를 먹여 Lv.{PET_MAX_LEVEL} 까지 키울 수 있습니다 (재료 판매가 1 = 경험치 1).</p>
      {ch.pets.length === 0 && <div className="text-center text-sm text-white/45 py-6">아직 펫이 없습니다. 던전을 완주해 알을 얻어 보세요.</div>}
      <div className="grid sm:grid-cols-2 gap-2">
        {ch.pets.map((p) => {
          const d = PET_MAP[p.species];
          return (
            <div key={p.id} className={`rounded-xl p-3 border ${p.active ? "border-gold-400/70 bg-gold-500/10" : "border-white/10 bg-ink-800"}`} data-testid="pet-card">
              <div className="flex items-center gap-3">
                <div className="text-3xl w-12 h-12 grid place-items-center rounded-full" style={{ background: `#${(d?.color ?? 0x888888).toString(16).padStart(6, "0")}33` }}>{d && <Pix name={`peticon_${p.species}`} alt={d.name} emoji={d.icon} size={36} />}</div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1"><b>{d?.name}</b><span className="text-xs text-white/50">Lv.{p.level}</span>{p.active && <span className="text-[10px] text-gold-300">· 함께하는 중</span>}</div>
                  <div className="text-xs text-aether-300">{petBonusText(p.species, p.level)}</div>
                  {p.level < PET_MAX_LEVEL ? <div className="mt-1"><Bar value={p.exp} max={p.toNext} color="linear-gradient(90deg,#4aa3ff,#9fd2ff)" /></div> : <div className="text-[11px] text-gold-300 mt-1">최대 레벨</div>}
                </div>
              </div>
              <div className="flex gap-1.5 mt-2">
                <button className={`btn text-xs flex-1 ${p.active ? "btn-dark" : "btn-gold"}`} onClick={() => setActive(p.id, !p.active)} data-testid="pet-active">{p.active ? "쉬게 하기" : "함께하기"}</button>
                {p.level < PET_MAX_LEVEL && <button className="btn btn-dark text-xs flex-1" onClick={() => setFeeding(feeding === p.id ? null : p.id)} data-testid="pet-feed-open">먹이 주기</button>}
              </div>
              {feeding === p.id && <Feeder petId={p.id} />}
            </div>
          );
        })}
      </div>
      <div className="text-[11px] text-white/40">펫 종류: {PETS.map((x, i) => <span key={x.id}>{i > 0 && " · "}<Pix name={`peticon_${x.id}`} alt="" emoji={x.icon} size={14} /> {x.name}({PET_BONUS_NAMES[x.bonus]})</span>)}</div>
    </div>
  );
}

function Feeder({ petId }: { petId: string }) {
  const ch = useGame((s) => s.ch)!;
  const foods = Object.entries(ch.materials).filter(([id, n]) => n > 0 && petFoodValue(id) > 0).sort((a, b) => petFoodValue(a[0]) - petFoodValue(b[0]));
  const feed = async (id: string, qty: number) => {
    const r = await charAction(`/pets/${petId}/feed`, { materials: { [id]: qty } });
    if (r) toast(`경험치 +${fmt(r.gained)}${r.levelsGained ? ` · Lv.${r.level} 달성!` : ""}`);
  };
  if (!foods.length) return <div className="text-xs text-white/45 mt-2">먹일 재료가 없습니다 (생활 · 몬스터 재료).</div>;
  return (
    <div className="mt-2 max-h-44 overflow-y-auto scroll-thin space-y-1" data-testid="pet-feeder">
      {foods.map(([id, n]) => (
        <div key={id} className="flex items-center gap-2 text-xs">
          <span className="flex-1 truncate"><Pix name={`item_${id}`} alt="" emoji={ITEMS[id]?.icon} size={16} /> {ITEMS[id]?.name} <span className="text-white/45">× {n} (개당 {petFoodValue(id)})</span></span>
          {n >= 10 && <button className="btn btn-dark text-[11px] px-2 py-0.5" onClick={() => feed(id, 10)}>10개</button>}
          <button className="btn btn-dark text-[11px] px-2 py-0.5" onClick={() => feed(id, n)} data-testid={`pet-feed-${id}`}>전부</button>
        </div>
      ))}
    </div>
  );
}
