import { useEffect, useMemo, useState } from "react";
import {
  CLASSES, ITEMS, LIFE_SKILLS, MONSTERS, NODES, RARITIES, RECIPES, SHOP, SKILL_NAMES, SLOTS, SLOT_NAMES, STAT_KEYS, STAT_NAMES, ZONES,
  type EquipDef, type LifeSkill, type Rarity, type StatKey,
} from "../../../shared/data";
import { createRng, enhancedStats, fight, type Activity } from "../../../shared/engine";
import { api } from "../api";
import { act, charAction, loadMe, setActivity, toast, useGame, type CharacterView } from "../store";
import { Bar, ItemIcon, Pix, RarityName, dur, fmt, statLine } from "./common";

const openEnhance = (uid: string) => useGame.setState({ enhanceUid: uid });
export function activityLabel(a: Activity) {
  return a.type === "hunt" ? `${MONSTERS[a.monsterId].name} 사냥` : a.type === "gather" ? `${NODES[a.nodeId].name} 채집` : "월드 보스 공격";
}

// ───────── 사냥터 · 생활 ─────────
/** 화면 안내용 승률 추정 (실제 결과는 서버 정산) */
function winRate(ch: CharacterView, monsterId: string) {
  const rng = createRng(`${ch.id}:${monsterId}:est`);
  let w = 0;
  for (let i = 0; i < 24; i++) if (fight(rng, ch.derived, MONSTERS[monsterId], { potion_small: 0, potion_large: 0 }).win) w++;
  return w / 24;
}

export function ActivityPanel() {
  const ch = useGame((s) => s.ch)!;
  const [tab, setTab] = useState<"hunt" | "life">(ch.activity?.type === "gather" ? "life" : "hunt");
  const rates = useMemo(() => Object.fromEntries(Object.keys(MONSTERS).map((m) => [m, winRate(ch, m)])), [ch.derived, ch.id]);
  const cur = ch.activity;
  return (
    <div>
      <div className="flex gap-2 mb-3">
        <button className={`btn ${tab === "hunt" ? "btn-gold" : "btn-dark"}`} onClick={() => setTab("hunt")}>⚔️ 사냥터</button>
        <button className={`btn ${tab === "life" ? "btn-gold" : "btn-dark"}`} onClick={() => setTab("life")}>🌿 생활 채집</button>
        {cur && <button className="btn btn-dark ml-auto" onClick={() => setActivity(null)}>휴식하기</button>}
      </div>
      <p className="text-xs text-white/50 mb-3">고른 활동은 브라우저를 닫아도 서버에서 최대 {Math.round(ch.capSec / 3600)}시간까지 계속됩니다.</p>
      {ZONES.map((z) => {
        const locked = ch.level < z.levels[0];
        return (
          <div key={z.id} className={`rounded-xl border border-white/10 p-3 mb-3 ${locked ? "opacity-50" : ""}`}>
            <div className="flex items-baseline justify-between">
              <div className="font-bold">{z.name}</div>
              <div className="text-xs text-white/50">Lv.{z.levels[0]}~{z.levels[1]} {locked && "🔒"}</div>
            </div>
            <div className="text-xs text-white/45 mb-2">{z.desc}</div>
            <div className="grid sm:grid-cols-3 gap-2">
              {tab === "hunt" ? z.monsters.map((id) => {
                const m = MONSTERS[id];
                const r = rates[id];
                const active = cur?.type === "hunt" && cur.monsterId === id;
                return (
                  <button key={id} disabled={locked} onClick={() => setActivity({ type: "hunt", zoneId: z.id, monsterId: id })} data-testid={`hunt-${id}`}
                    className={`rounded-lg p-2 text-left border ${active ? "border-gold-400 bg-gold-500/15" : "border-white/10 bg-ink-800 hover:border-white/30"}`}>
                    <div className="text-sm font-bold">{m.name} <span className="text-white/50 font-normal">Lv.{m.level}</span></div>
                    <div className="text-[11px] text-white/50">EXP {m.exp} · 골드 {m.gold[0]}~{m.gold[1]}</div>
                    <div className={`text-[11px] font-bold ${r > 0.95 ? "text-green-400" : r > 0.6 ? "text-yellow-300" : "text-red-400"}`}>{r > 0.95 ? "안전" : r > 0.6 ? "주의 (물약 필요)" : "위험"}</div>
                  </button>
                );
              }) : z.nodes.map((id) => {
                const n = NODES[id];
                const sk = ch.skills[n.skill];
                const low = sk.level < n.reqLevel;
                const active = cur?.type === "gather" && cur.nodeId === id;
                return (
                  <button key={id} disabled={locked || low} onClick={() => setActivity({ type: "gather", nodeId: id })} data-testid={`gather-${id}`}
                    className={`rounded-lg p-2 text-left border disabled:opacity-50 ${active ? "border-gold-400 bg-gold-500/15" : "border-white/10 bg-ink-800 hover:border-white/30"}`}>
                    <div className="text-sm font-bold"><Pix name={`life_${n.skill}`} alt="" emoji={LIFE_SKILLS.find((s) => s.id === n.skill)?.icon} size={16} /> {n.name}</div>
                    <div className="text-[11px] text-white/50">{ITEMS[n.item].name} · {n.actionSec}초</div>
                    <div className={`text-[11px] ${low ? "text-red-400" : "text-white/45"}`}>{SKILL_NAMES[n.skill]} Lv.{n.reqLevel} 필요</div>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ───────── 캐릭터 ─────────
export function CharacterPanel() {
  const ch = useGame((s) => s.ch)!;
  const [alloc, setAlloc] = useState<Record<StatKey, number>>({ str: 0, dex: 0, int: 0, vit: 0 });
  const used = STAT_KEYS.reduce((s, k) => s + alloc[k], 0);
  const c = CLASSES[ch.classId];
  const d = ch.derived;
  const equipped = Object.fromEntries(ch.items.filter((i) => i.equippedSlot).map((i) => [i.equippedSlot!, i]));
  return (
    <div className="grid md:grid-cols-2 gap-4">
      <div>
        <div className="text-sm text-white/60">{c.name} · Lv.{ch.level}</div>
        <div className="text-2xl font-extrabold text-gold-300">전투력 {fmt(d.power)}</div>
        <div className="grid grid-cols-2 gap-2 mt-3 text-sm">
          {[["HP", fmt(d.maxHp)], ["공격력", fmt(d.atk)], ["방어력", fmt(d.def)], ["치명타", `${(d.crit * 100).toFixed(1)}%`], ["공격 간격", `${d.interval}초`], ["처치 / 쓰러짐", `${fmt(ch.kills)} / ${fmt(ch.deaths)}`]].map(([k, v]) => (
            <div key={k} className="rounded-lg bg-ink-800 px-3 py-2 flex justify-between"><span className="text-white/50">{k}</span><b>{v}</b></div>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between">
          <div className="font-bold">능력치</div>
          <div className="text-xs text-gold-300">남은 포인트 {ch.freePoints - used}</div>
        </div>
        {STAT_KEYS.map((k) => (
          <div key={k} className="flex items-center gap-2 mt-2 text-sm">
            <span className="w-12 text-white/60">{STAT_NAMES[k]}{c.mainStat === k && <span className="text-gold-400">★</span>}</span>
            <b className="w-10">{ch.stats[k]}{alloc[k] > 0 && <span className="text-green-400">+{alloc[k]}</span>}</b>
            <button className="btn btn-dark px-2 py-0.5" disabled={alloc[k] === 0} onClick={() => setAlloc({ ...alloc, [k]: alloc[k] - 1 })}>−</button>
            <button className="btn btn-dark px-2 py-0.5" disabled={used >= ch.freePoints} onClick={() => setAlloc({ ...alloc, [k]: alloc[k] + 1 })}>+</button>
            <button className="btn btn-dark px-2 py-0.5 text-xs" disabled={used >= ch.freePoints} onClick={() => setAlloc({ ...alloc, [k]: alloc[k] + ch.freePoints - used })}>모두</button>
          </div>
        ))}
        <button className="btn btn-gold w-full mt-3" disabled={used === 0} onClick={async () => { if (await charAction("/stats", { alloc }, "능력치를 올렸습니다")) setAlloc({ str: 0, dex: 0, int: 0, vit: 0 }); }}>적용</button>
        <p className="text-[11px] text-white/40 mt-2">★ 주 능력치는 공격력, 체력은 HP · 방어, 민첩은 치명타를 올립니다.</p>
      </div>
      <div>
        <div className="font-bold mb-2">장비</div>
        <div className="space-y-2">
          {SLOTS.map((slot) => {
            const it = equipped[slot];
            return (
              <div key={slot} className="flex items-center gap-3 rounded-lg bg-ink-800 p-2">
                {it ? <ItemIcon itemId={it.itemId} rarity={it.rarity as Rarity} /> : <div className="w-10 h-10 rounded-lg border border-dashed border-white/15" />}
                <div className="flex-1 min-w-0">
                  <div className="text-[11px] text-white/40">{SLOT_NAMES[slot]}</div>
                  {it ? <><RarityName itemId={it.itemId} rarity={it.rarity as Rarity} enhance={it.enhance} /><div className="text-[11px] text-white/55">{statLine(enhancedStats(it.stats, it.enhance))}</div></> : <div className="text-sm text-white/30">비어 있음</div>}
                </div>
                {it && <button className="btn btn-dark text-xs" onClick={() => openEnhance(it.uid)} data-testid={`enhance-${slot}`}>강화</button>}
                {it && <button className="btn btn-dark text-xs" onClick={() => charAction("/unequip", { slot })}>해제</button>}
              </div>
            );
          })}
        </div>
        <div className="font-bold mt-4 mb-2">생활 스킬</div>
        {LIFE_SKILLS.map((s) => {
          const v = ch.skills[s.id as LifeSkill];
          return (
            <div key={s.id} className="mb-2 text-sm">
              <div className="flex justify-between"><span><Pix name={`life_${s.id}`} alt="" emoji={s.icon} size={16} /> {s.name}</span><b>Lv.{v.level}</b></div>
              <Bar value={v.xp} max={v.toNext} color="#5ad16b" />
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ───────── 가방 ─────────
export function InventoryPanel() {
  const ch = useGame((s) => s.ch)!;
  const bag = ch.items.filter((i) => !i.equippedSlot);
  const [sel, setSel] = useState<string[]>([]);
  const mats = Object.entries(ch.materials).filter(([, q]) => q > 0);
  const sellRarity = (max: Rarity) => {
    const idx = RARITIES.findIndex((r) => r.id === max);
    const uids = bag.filter((i) => !i.locked && RARITIES.findIndex((r) => r.id === i.rarity) <= idx).map((i) => i.uid);
    if (uids.length) charAction("/sell", { itemUids: uids }, `${uids.length}개 판매`);
  };
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <div className="font-bold">장비 ({bag.length}/120)</div>
        <div className="flex gap-2">
          <button className="btn btn-dark text-xs" onClick={() => sellRarity("common")}>일반 모두 판매</button>
          <button className="btn btn-dark text-xs" onClick={() => sellRarity("uncommon")}>고급 이하 판매</button>
          {sel.length > 0 && <button className="btn btn-gold text-xs" onClick={async () => { if (await charAction("/sell", { itemUids: sel }, "판매했습니다")) setSel([]); }}>선택 {sel.length}개 판매</button>}
        </div>
      </div>
      {bag.length === 0 && <p className="text-sm text-white/40 mb-3">사냥에서 장비를 얻을 수 있습니다.</p>}
      <div className="grid sm:grid-cols-2 gap-2 mb-4">
        {bag.map((i) => {
          const def = ITEMS[i.itemId] as EquipDef;
          const cur = ch.items.find((x) => x.equippedSlot === def.slot);
          const score = (x: { stats: typeof i.stats; enhance: number }) => { const t = enhancedStats(x.stats, x.enhance); return t.atk + t.def + t.hp / 8 + t.crit * 300; };
          const better = !cur || score(i) > score(cur);
          const usable = (!def.classOnly || def.classOnly === ch.classId) && ch.level >= def.reqLevel;
          return (
            <div key={i.uid} className={`flex items-center gap-2 rounded-lg p-2 border ${sel.includes(i.uid) ? "border-gold-400" : "border-white/5"} bg-ink-800`}>
              <input type="checkbox" checked={sel.includes(i.uid)} disabled={i.locked} onChange={(e) => setSel(e.target.checked ? [...sel, i.uid] : sel.filter((x) => x !== i.uid))} />
              <ItemIcon itemId={i.itemId} rarity={i.rarity as Rarity} />
              <div className="flex-1 min-w-0">
                <div className="text-sm truncate"><RarityName itemId={i.itemId} rarity={i.rarity as Rarity} enhance={i.enhance} /> {usable && better && <span className="tag bg-green-600/40 text-green-200">▲</span>}</div>
                <div className="text-[11px] text-white/55">{SLOT_NAMES[def.slot]} · {statLine(enhancedStats(i.stats, i.enhance))}</div>
                {!usable && <div className="text-[11px] text-red-300">{def.classOnly && def.classOnly !== ch.classId ? `${CLASSES[def.classOnly].name} 전용` : `Lv.${def.reqLevel} 필요`}</div>}
              </div>
              <button className="text-xs" title={i.locked ? "잠금 해제" : "잠그기"} onClick={() => charAction("/lock", { itemUid: i.uid, locked: !i.locked })}>{i.locked ? "🔒" : "🔓"}</button>
              <button className="btn btn-dark text-xs px-2" title="강화" onClick={() => openEnhance(i.uid)}>⚒</button>
              <button className="btn btn-blue text-xs" disabled={!usable} onClick={() => charAction("/equip", { itemUid: i.uid }, "장착했습니다")}>장착</button>
            </div>
          );
        })}
      </div>
      <div className="font-bold mb-2">재료 · 소비</div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {mats.map(([id, q]) => (
          <div key={id} className="flex items-center gap-2 rounded-lg bg-ink-800 p-2">
            <ItemIcon itemId={id} size={34} />
            <div className="flex-1 min-w-0">
              <div className="text-xs truncate">{ITEMS[id]?.name}</div>
              <div className="text-sm font-bold">×{fmt(q)}</div>
            </div>
            {ITEMS[id]?.kind === "material" && <button className="btn btn-dark text-[11px] px-2" onClick={() => charAction("/sell", { materials: { [id]: q } }, `${ITEMS[id].name} ${q}개 판매`)}>판매</button>}
          </div>
        ))}
      </div>
    </div>
  );
}

// ───────── 제작 ─────────
export function CraftPanel() {
  const ch = useGame((s) => s.ch)!;
  const [skill, setSkill] = useState<"smithing" | "alchemy">("smithing");
  const [onlyMine, setOnlyMine] = useState(true);
  const list = Object.values(RECIPES).filter((r) => r.skill === skill).filter((r) => {
    const out = ITEMS[r.output];
    return !onlyMine || out.kind !== "equipment" || !(out as EquipDef).classOnly || (out as EquipDef).classOnly === ch.classId;
  });
  const can = (rid: string) => {
    const r = RECIPES[rid];
    return Math.min(...Object.entries(r.inputs).map(([k, q]) => Math.floor((ch.materials[k] ?? 0) / q)), r.gold ? Math.floor(ch.gold / r.gold) : Infinity);
  };
  return (
    <div>
      <div className="flex gap-2 mb-3 items-center">
        <button className={`btn ${skill === "smithing" ? "btn-gold" : "btn-dark"}`} onClick={() => setSkill("smithing")}>🔨 대장 기술 Lv.{ch.skills.smithing.level}</button>
        <button className={`btn ${skill === "alchemy" ? "btn-gold" : "btn-dark"}`} onClick={() => setSkill("alchemy")}>⚗️ 연금술 Lv.{ch.skills.alchemy.level}</button>
        <label className="ml-auto text-xs text-white/60 flex items-center gap-1"><input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />내 직업 무기만</label>
      </div>
      <p className="text-xs text-white/50 mb-3">숙련도가 높을수록 높은 등급 장비가 나올 확률이 오릅니다.</p>
      <div className="space-y-2">
        {list.map((r) => {
          const n = can(r.id);
          const low = ch.skills[r.skill].level < r.reqLevel;
          return (
            <div key={r.id} className={`flex items-center gap-3 rounded-lg bg-ink-800 p-2 ${low ? "opacity-50" : ""}`}>
              <ItemIcon itemId={r.output} />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-bold">{r.name} {r.qty > 1 && `×${r.qty}`}</div>
                <div className="text-[11px] text-white/55">
                  {Object.entries(r.inputs).map(([k, q]) => <span key={k} className={(ch.materials[k] ?? 0) >= q ? "" : "text-red-300"}>{ITEMS[k].name} {q} · </span>)}
                  {r.gold > 0 && <span className={ch.gold >= r.gold ? "" : "text-red-300"}>{fmt(r.gold)} 골드</span>}
                </div>
                {low && <div className="text-[11px] text-red-300">{SKILL_NAMES[r.skill]} Lv.{r.reqLevel} 필요</div>}
              </div>
              <button className="btn btn-blue text-xs" disabled={low || n < 1} onClick={() => charAction("/craft", { recipeId: r.id, times: 1 }, "제작했습니다")}>제작</button>
              <button className="btn btn-dark text-xs" disabled={low || n < 2} onClick={() => charAction("/craft", { recipeId: r.id, times: Math.min(n, ITEMS[r.output].kind === "equipment" ? 10 : 50) }, "제작했습니다")}>최대 {Math.min(n, ITEMS[r.output].kind === "equipment" ? 10 : 50)}</button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ───────── 상점 ─────────
export function ShopPanel() {
  const ch = useGame((s) => s.ch)!;
  const me = useGame((s) => s.me)!;
  const buy = async (shopId: string, qty: number) => {
    const r = await charAction("/shop", { shopId, qty, requestId: crypto.randomUUID() }, "구매했습니다");
    if (r) loadMe();
  };
  return (
    <div className="space-y-2">
      <p className="text-xs text-white/50">GP 상품은 게임 활동으로 모은 GP 로만 살 수 있습니다. 유료 · 확률형 상품은 없습니다.</p>
      {SHOP.map((s) => {
        const bal = s.currency === "GP" ? me.wallet.GP : ch.gold;
        return (
          <div key={s.id} className="flex items-center gap-3 rounded-lg bg-ink-800 p-2">
            <ItemIcon itemId={s.item} />
            <div className="flex-1">
              <div className="text-sm font-bold">{s.name}</div>
              <div className={`text-xs ${s.currency === "GP" ? "text-aether-300" : "text-gold-300"}`}>{fmt(s.price)} {s.currency === "GP" ? "GP" : "골드"}</div>
            </div>
            <button className="btn btn-gold text-xs" disabled={bal < s.price} onClick={() => buy(s.id, 1)}>구매</button>
            {s.currency === "gold" && <button className="btn btn-dark text-xs" disabled={bal < s.price * 10} onClick={() => buy(s.id, 10)}>×10</button>}
          </div>
        );
      })}
    </div>
  );
}

// ───────── 퀘스트 (오른쪽) ─────────
export function QuestList() {
  const ch = useGame((s) => s.ch)!;
  const me = useGame((s) => s.me)!;
  const attend = async () => { const r = await act(() => api("POST", "/attendance"), "출석 완료!"); if (r) { toast(`+${r.gp} GP`); loadMe(); } };
  return (
    <div className="space-y-2">
      <div className="rounded-lg bg-ink-800 p-2 flex items-center gap-2">
        <div className="text-xl">📅</div>
        <div className="flex-1"><div className="text-sm font-bold">일일 출석</div><div className="text-[11px] text-aether-300">+10 GP</div></div>
        <button className="btn btn-gold text-xs" disabled={me.attendedToday} onClick={attend} data-testid="attend">{me.attendedToday ? "완료" : "출석"}</button>
      </div>
      {ch.quests.map((q) => (
        <div key={q.id} className="rounded-lg bg-ink-800 p-2">
          <div className="flex items-center justify-between text-sm"><b>{q.name}</b><span className="text-[11px] text-white/50">{q.progress}/{q.target}</span></div>
          <Bar value={q.progress} max={q.target} color="#f7c75b" />
          <div className="flex items-center justify-between mt-1">
            <span className="text-[11px] text-aether-300">+{q.gp} GP · +{q.gold} 골드</span>
            <button className="btn btn-gold text-[11px] px-2 py-0.5" disabled={q.claimed || q.progress < q.target} onClick={async () => { const r = await charAction(`/quests/${q.id}/claim`, undefined, "보상을 받았습니다"); if (r) loadMe(); }}>{q.claimed ? "받음" : "받기"}</button>
          </div>
        </div>
      ))}
      <div className="text-[11px] text-white/40">오늘 GP {me.gpToday}/{me.gpDailyCap} (하루 상한)</div>
    </div>
  );
}

// ───────── 지갑 ─────────
interface LedgerRow { id: number; amount: number; balance_after: number; reason: string; ref_id: string | null; reverses_id: number | null; test_mode: boolean; created_at: string }
const REASON: Record<string, string> = { attendance: "출석", quest: "일일 퀘스트", achievement: "레벨 업적", shop: "GP 상점", sales_buyer: "구매 확정", sales_referrer: "추천 구매 확정", sales_refund: "환불 회수", admin_adjust: "운영 조정", admin_reversal: "운영 취소" };
export function WalletPanel() {
  const me = useGame((s) => s.me)!;
  const [cur, setCur] = useState<"GP" | "SP">("GP");
  const [rows, setRows] = useState<LedgerRow[] | null>(null);
  useEffect(() => { setRows(null); api("GET", `/wallet/ledger?currency=${cur}`).then((r) => setRows(r.entries)).catch(() => setRows([])); }, [cur, me.wallet.GP, me.wallet.SP]);
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 mb-4">
        <button onClick={() => setCur("GP")} className={`rounded-xl p-3 text-left border ${cur === "GP" ? "border-aether-400" : "border-white/10"} bg-ink-800`}>
          <div className="text-xs text-white/50">GP · 게임 포인트</div><div className="text-2xl font-extrabold text-aether-300">{fmt(me.wallet.GP)}</div>
          <div className="text-[11px] text-white/40">출석 · 퀘스트 · 업적으로 획득</div>
        </button>
        <button onClick={() => setCur("SP")} className={`rounded-xl p-3 text-left border ${cur === "SP" ? "border-gold-400" : "border-white/10"} bg-ink-800`}>
          <div className="text-xs text-white/50">SP · 세일즈 포인트</div><div className={`text-2xl font-extrabold ${me.wallet.SP < 0 ? "text-red-400" : "text-gold-300"}`}>{fmt(me.wallet.SP)}</div>
          <div className="text-[11px] text-white/40">{me.wallet.SP < 0 ? "환불로 회수 대기 중" : "확정된 구매 · 추천 실적"}</div>
        </button>
      </div>
      <div className="text-xs text-white/45 mb-2">모든 적립 · 사용 · 회수 기록입니다. 기록은 고칠 수 없고, 취소는 반대 기록으로 남습니다.</div>
      {rows === null ? <div className="text-sm text-white/40">불러오는 중…</div> : rows.length === 0 ? <div className="text-sm text-white/40">아직 기록이 없습니다.</div> : (
        <div className="space-y-1">
          {rows.map((r) => (
            <div key={r.id} className="flex items-center gap-2 text-sm rounded bg-ink-800 px-3 py-1.5">
              <span className="text-white/40 text-[11px] w-28 shrink-0">{new Date(r.created_at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
              <span className="flex-1">{REASON[r.reason] ?? r.reason}{r.test_mode && <span className="tag bg-purple-600/40 text-purple-200 ml-1">테스트</span>}{r.reverses_id && <span className="text-white/40 text-[11px]"> (#{r.reverses_id} 취소)</span>}</span>
              <b className={r.amount > 0 ? "text-green-400" : "text-red-400"}>{r.amount > 0 ? "+" : ""}{fmt(r.amount)}</b>
              <span className="text-white/40 text-[11px] w-16 text-right">{fmt(r.balance_after)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ───────── 세일즈 퀘스트 ─────────
interface SalesView { invited: number; missions: { id: string; name: string; desc: string; status: string; progress?: number }[]; events: { id: string; orderId: string; product: string; amountKrw: number; status: string; rejectReason: string | null; testMode: boolean; role: string; sp: number; holdUntil: string }[] }
const SALE_STATUS: Record<string, [string, string]> = { pending: ["확정 대기", "text-yellow-300"], confirmed: ["확정 · SP 적립", "text-green-400"], refunded: ["환불 · 취소", "text-red-400"], rejected: ["인정 안 됨", "text-white/40"] };
export function SalesPanel() {
  const me = useGame((s) => s.me)!;
  const [v, setV] = useState<SalesView | null>(null);
  useEffect(() => { api("GET", "/sales").then(setV).catch(() => {}); }, []);
  const link = `${location.origin}${location.pathname}?ref=${me.account.referralCode}`;
  return (
    <div>
      <div className="rounded-xl border border-gold-500/40 bg-gold-500/5 p-3 mb-4">
        <div className="text-xs text-white/60">내 추천 코드</div>
        <div className="flex items-center gap-2 mt-1">
          <b className="text-xl tracking-widest text-gold-300">{me.account.referralCode}</b>
          <button className="btn btn-dark text-xs ml-auto" onClick={() => navigator.clipboard?.writeText(link).then(() => toast("초대 링크를 복사했습니다"))}>초대 링크 복사</button>
        </div>
        <div className="text-[11px] text-white/45 mt-1">초대한 친구 {v?.invited ?? 0}명 · 친구가 가입할 때만 등록되며 나중에 바꿀 수 없습니다.</div>
      </div>
      <div className="space-y-2 mb-4">
        {v?.missions.map((m) => (
          <div key={m.id} className="rounded-lg bg-ink-800 p-3 flex items-start gap-3">
            <div className="text-xl">{m.status === "done" ? "✅" : m.status === "pending" ? "⏳" : "🎯"}</div>
            <div className="flex-1"><div className="font-bold text-sm">{m.name}</div><div className="text-[11px] text-white/55">{m.desc}</div></div>
            <span className={`text-xs ${m.status === "done" ? "text-green-400" : m.status === "pending" ? "text-yellow-300" : "text-white/40"}`}>{m.status === "done" ? "달성" : m.status === "pending" ? "확정 대기" : "진행 전"}</span>
          </div>
        ))}
      </div>
      <div className="font-bold text-sm mb-2">실적 내역</div>
      {!v?.events.length ? <p className="text-sm text-white/40">아직 검증된 주문이 없습니다. 실제 결제 완료 주문만 비트파크 주문 서버에서 들어옵니다.</p> : v.events.map((e) => (
        <div key={e.id} className="rounded bg-ink-800 px-3 py-2 mb-1 text-sm">
          <div className="flex justify-between"><span>{e.product} {e.testMode && <span className="tag bg-purple-600/40 text-purple-200">테스트</span>}</span><span className={SALE_STATUS[e.status]?.[1]}>{SALE_STATUS[e.status]?.[0]}</span></div>
          <div className="text-[11px] text-white/45">{e.role === "buyer" ? "내 구매" : "추천 친구 구매"} · {fmt(e.amountKrw)}원 · {e.sp > 0 ? `${fmt(e.sp)} SP` : "SP 없음"}{e.status === "pending" && ` · ${new Date(e.holdUntil).toLocaleDateString("ko-KR")} 확정 예정`}</div>
        </div>
      ))}
      <p className="text-[11px] text-white/35 mt-3">SP 는 결제 확인 · 환불 기간이 지난 뒤 확정되며, 환불 · 취소되면 회수됩니다. 현금 교환은 지원하지 않습니다.</p>
    </div>
  );
}

// ───────── 랭킹 ─────────
export function RankPanel() {
  const [r, setR] = useState<{ level: { name: string; classId: string; level: number; power: number }[]; power: { name: string; classId: string; level: number; power: number }[] } | null>(null);
  const [tab, setTab] = useState<"level" | "power">("level");
  useEffect(() => { api("GET", "/rankings").then(setR).catch(() => {}); }, []);
  return (
    <div>
      <div className="flex gap-2 mb-3">
        <button className={`btn ${tab === "level" ? "btn-gold" : "btn-dark"}`} onClick={() => setTab("level")}>레벨</button>
        <button className={`btn ${tab === "power" ? "btn-gold" : "btn-dark"}`} onClick={() => setTab("power")}>전투력</button>
      </div>
      {r?.[tab].map((x, i) => (
        <div key={x.name} className="flex items-center gap-3 rounded bg-ink-800 px-3 py-1.5 mb-1 text-sm">
          <b className={`w-6 ${i < 3 ? "text-gold-400" : "text-white/50"}`}>{i + 1}</b>
          <span className="flex-1">{x.name} <span className="text-white/40 text-xs">{CLASSES[x.classId as keyof typeof CLASSES]?.name}</span></span>
          <span className="text-xs text-white/60">Lv.{x.level}</span>
          <span className="text-xs text-gold-300 w-20 text-right">{fmt(x.power)}</span>
        </div>
      ))}
    </div>
  );
}

// ───────── 정산 결과 ─────────
export function SummaryModal() {
  const s = useGame((x) => x.summary);
  if (!s) return null;
  const close = () => useGame.setState({ summary: null });
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={close}>
      <div className="panel pop w-full max-w-md p-5" onClick={(e) => e.stopPropagation()} data-testid="summary">
        <div className="panel-title text-lg text-center">모험 보고서</div>
        <div className="text-center text-xs text-white/50 mt-1">
          {dur(s.usedSec)} 동안 {activityLabel(s.activity)}
          {s.cappedSec > 0 && <span className="text-red-300"> · 최대 보관 시간을 넘어 {dur(s.cappedSec)}은 쌓이지 않았습니다</span>}
        </div>
        {s.levelsGained > 0 && <div className="mt-3 text-center text-2xl font-extrabold text-gold-300">LEVEL UP! Lv.{s.level}</div>}
        <div className="grid grid-cols-3 gap-2 mt-4 text-center">
          {s.activity.type === "boss" ? (
            <><Stat k="보스 피해" v={fmt(s.bossDamage)} /><Stat k="처치" v={s.bossKilled ? "마지막 일격!" : "-"} /><Stat k="길드 경험치" v={`+${fmt(s.guildExp)}`} /></>
          ) : s.activity.type === "hunt" ? (
            <><Stat k="처치" v={fmt(s.kills)} /><Stat k="경험치" v={`+${fmt(s.exp)}`} /><Stat k="골드" v={`+${fmt(s.gold + s.soldOverflowGold)}`} /></>
          ) : (
            <><Stat k="채집" v={fmt(s.gathers)} /><Stat k={`${s.skill ? SKILL_NAMES[s.skill] : ""} 경험치`} v={`+${fmt(s.skillXp)}`} /><Stat k="골드" v="0" /></>
          )}
        </div>
        {(s.guildBonusExp > 0 || s.guildBonusGold > 0) && <div className="text-xs text-green-300 text-center mt-2">길드 보너스 경험치 +{fmt(s.guildBonusExp)} · 골드 +{fmt(s.guildBonusGold)} (포함)</div>}
        {(s.petBonusExp > 0 || s.petBonusGold > 0) && <div className="text-xs text-aether-300 text-center mt-1">🐾 펫 보너스 {s.petBonusExp ? `경험치 +${fmt(s.petBonusExp)}` : `골드 +${fmt(s.petBonusGold)}`} (포함)</div>}
        {s.activity.type === "boss" && <div className="text-xs text-white/50 text-center mt-2">보스가 쓰러지면 피해 순위에 따라 보상을 받습니다 (월드 보스 메뉴)</div>}
        {s.deaths > 0 && <div className="text-xs text-red-300 text-center mt-2">{s.deaths}번 쓰러졌습니다. 더 쉬운 몬스터나 물약을 준비하세요.</div>}
        {(s.potionsUsed.potion_small + s.potionsUsed.potion_large) > 0 && <div className="text-xs text-white/50 text-center mt-1">물약 {s.potionsUsed.potion_small + s.potionsUsed.potion_large}개 사용</div>}
        <div className="flex flex-wrap gap-2 mt-4 justify-center">
          {Object.entries(s.items).map(([id, q]) => <div key={id} className="flex items-center gap-1 rounded bg-ink-800 px-2 py-1 text-xs"><ItemIcon itemId={id} size={22} />{ITEMS[id]?.name} ×{q}</div>)}
          {[...s.gear].sort((a, b) => RARITIES.findIndex((r) => r.id === b.rarity) - RARITIES.findIndex((r) => r.id === a.rarity)).slice(0, 8).map((g) => <div key={g.uid} className="flex items-center gap-1 rounded bg-ink-800 px-2 py-1 text-xs"><ItemIcon itemId={g.itemId} rarity={g.rarity} size={22} /><RarityName itemId={g.itemId} rarity={g.rarity} /></div>)}
          {s.gear.length > 8 && <div className="rounded bg-ink-800 px-2 py-1 text-xs text-white/60">외 장비 {s.gear.length - 8}개 (가방)</div>}
        </div>
        {s.achievements.map((a) => <div key={a.level} className="text-center text-sm text-aether-300 mt-2">🏆 Lv.{a.level} 달성 업적 {a.gp > 0 ? `+${a.gp} GP` : "(오늘 GP 상한 도달)"}</div>)}
        <button className="btn btn-gold w-full mt-5" onClick={close} data-testid="summary-ok">받기</button>
      </div>
    </div>
  );
}
function Stat({ k, v }: { k: string; v: string }) {
  return <div className="rounded-lg bg-ink-800 py-2"><div className="text-[11px] text-white/50">{k}</div><div className="font-extrabold">{v}</div></div>;
}
