import { useEffect, useMemo, useState } from "react";
import { BOSS_ARENA, CLASSES, COMBAT_SKILL_MAP, WORLD_BOSS_MAP, ZONE_MAP, ZONES } from "../../../shared/data";
import PhaserView from "../game/PhaserView";
import { loadFxQuality, saveFxQuality, type FxQuality } from "../game/vfx";
import { isMuted, setMuted } from "../game/audio";
import { claimNow, loadBoss, loadMe, sendChat, useGame, type ChatChannel } from "../store";
import { Bar, Panel, Pix, dur, fmt } from "./common";
import { BossPanel, EnhanceDialog, GuildPanel } from "./features";
import { DungeonPanel, PetPanel } from "./dungeon";
import { SkillPanel } from "./skills";
import { ArenaPanel } from "./arena";
import { ActivityPanel, CharacterPanel, CraftPanel, InventoryPanel, QuestList, RankPanel, SalesPanel, ShopPanel, SummaryModal, WalletPanel, activityLabel } from "./panels";

type Tab = "activity" | "character" | "skill" | "bag" | "craft" | "shop" | "dungeon" | "arena" | "pet" | "boss" | "guild" | "wallet" | "sales" | "rank";
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "activity", label: "사냥 · 생활", icon: "🗺️" },
  { id: "character", label: "캐릭터", icon: "🧝" },
  { id: "skill", label: "스킬", icon: "📘" },
  { id: "bag", label: "가방", icon: "🎒" },
  { id: "craft", label: "제작", icon: "🔨" },
  { id: "shop", label: "상점", icon: "🏪" },
  { id: "dungeon", label: "던전", icon: "🏰" },
  { id: "arena", label: "아레나", icon: "⚔️" },
  { id: "pet", label: "펫", icon: "🐾" },
  { id: "boss", label: "월드 보스", icon: "🐉" },
  { id: "guild", label: "길드", icon: "🛡️" },
  { id: "wallet", label: "지갑", icon: "💎" },
  { id: "sales", label: "세일즈 퀘스트", icon: "🤝" },
  { id: "rank", label: "랭킹", icon: "🏆" },
];

export default function GameScreen() {
  const ch = useGame((s) => s.ch);
  const me = useGame((s) => s.me)!;
  const players = useGame((s) => s.players);
  const boss = useGame((s) => s.boss);
  const fightingBoss = ch?.activity?.type === "boss";
  const [tab, setTab] = useState<Tab | null>(null);
  const [tick, setTick] = useState(0);

  // 접속 중에도 1분마다 서버 정산 (보상은 서버 기준)
  useEffect(() => {
    const a = setInterval(() => { claimNow(); loadMe().catch(() => {}); }, 60_000);
    const b = setInterval(() => setTick((t) => t + 1), 1000);
    return () => { clearInterval(a); clearInterval(b); };
  }, []);
  // 보스 전장에 있으면 공유 체력을 자주 갱신
  useEffect(() => {
    if (!fightingBoss) return;
    loadBoss();
    const t = setInterval(() => loadBoss(), 15_000);
    return () => clearInterval(t);
  }, [fightingBoss]);

  const petSpecies = ch?.pets.find((p) => p.active)?.species ?? null;
  const st = ch?.derived.skills?.strike;
  const strikeKey = st ? `${st.id}:${st.mult}` : "";
  const strikeInfo = useMemo(() => (st ? { name: COMBAT_SKILL_MAP[st.id]?.name ?? "", icon: COMBAT_SKILL_MAP[st.id]?.icon ?? "", mult: st.mult, cd: st.cd } : null), [strikeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const modalOpen = useGame((x) => !!x.summary);
  const sync = useMemo(() => ({
    paused: modalOpen,
    zoneId: !ch?.activity ? ZONES[0].id : ch.activity.type === "hunt" ? ch.activity.zoneId : ch.activity.type === "boss" ? BOSS_ARENA.id
      : ZONES.find((z) => z.nodes.includes((ch.activity as { nodeId: string }).nodeId))?.id ?? ZONES[0].id,
    activity: ch?.activity ?? null,
    self: ch ? { name: ch.name, classId: ch.classId, level: ch.level, atk: ch.derived.atk, interval: ch.derived.interval, pet: petSpecies, strike: strikeInfo } : null,
    players,
    boss: fightingBoss && boss?.boss ? { id: boss.boss.instance, bossId: boss.boss.bossId, name: boss.boss.name, level: boss.boss.level, hp: boss.boss.hp, maxHp: boss.boss.maxHp, def: boss.boss.def } : null,
  }), [ch?.activity, ch?.name, ch?.classId, ch?.level, ch?.derived.atk, ch?.derived.interval, petSpecies, strikeInfo, players, fightingBoss, boss?.boss, modalOpen]);

  if (!ch) return <div className="h-full grid place-items-center text-white/50">불러오는 중…</div>;
  const zone = ZONE_MAP[sync.zoneId] ?? BOSS_ARENA;
  const pending = ch.activity ? Math.min(ch.capSec, (Date.now() - Date.parse(ch.lastSettledAt)) / 1000) : 0;
  void tick;
  const doing = !ch.activity ? "휴식 중" : fightingBoss && !boss?.boss ? "보스 등장 대기 중" : `${activityLabel(ch.activity)} 중`;

  return (
    <div className="h-full flex flex-col">
      {/* 상단: 레벨 · HP · 재화 */}
      <header className="flex items-center gap-3 px-3 py-2 short:py-1 bg-ink-900/95 border-b border-gold-500/20 z-10">
        <button className="flex items-center gap-2" onClick={() => useGame.setState({ charId: null, ch: null })} title="캐릭터 선택">
          <div className="w-9 h-9 rounded-full grid place-items-center text-lg" style={{ background: `#${CLASSES[ch.classId].color.toString(16).padStart(6, "0")}` }}>{ch.level}</div>
          <div className="text-left leading-tight hidden sm:block">
            <div className="font-bold text-sm">{ch.name}</div>
            <div className="text-[11px] text-white/50">{CLASSES[ch.classId].name}</div>
          </div>
        </button>
        <div className="flex-1 max-w-xs">
          <div className="flex justify-between text-[10px] text-white/50"><span>EXP</span><span>{((ch.exp / ch.expToNext) * 100).toFixed(1)}%</span></div>
          <Bar value={ch.exp} max={ch.expToNext} color="linear-gradient(90deg,#5fb8ff,#9fd8ff)" />
          <div className="flex justify-between text-[10px] text-white/50 mt-0.5"><span>HP</span><span>{fmt(ch.derived.maxHp)}</span></div>
          <Bar value={1} max={1} color="linear-gradient(90deg,#e74c3c,#ff8a7a)" />
        </div>
        <div className="ml-auto flex items-center gap-2 sm:gap-4 text-sm">
          <span title="골드" data-testid="gold">🪙 <b className="text-gold-300">{fmt(ch.gold)}</b></span>
          <span title="게임 포인트">GP <b className="text-aether-300">{fmt(me.wallet.GP)}</b></span>
          <span title="세일즈 포인트">SP <b className={me.wallet.SP < 0 ? "text-red-400" : "text-gold-400"}>{fmt(me.wallet.SP)}</b></span>
        </div>
      </header>

      <div className="flex-1 relative flex min-h-0">
        {/* 왼쪽: 캐릭터 · 같은 지역 플레이어 */}
        <aside className="hidden lg:flex flex-col gap-3 w-64 p-3 z-10">
          <div className="panel p-3">
            <div className="text-xs text-white/50">현재 위치</div>
            <div className="font-bold">{zone.name}</div>
            <div className="text-sm text-aether-300 mt-1">{doing}</div>
            {ch.activity && <div className="text-[11px] text-white/50 mt-1">쌓인 시간 {dur(pending)} / {dur(ch.capSec)}</div>}
            <div className="grid grid-cols-2 gap-1 text-xs mt-2">
              <span className="text-white/50">공격 <b className="text-white">{ch.derived.atk}</b></span>
              <span className="text-white/50">방어 <b className="text-white">{ch.derived.def}</b></span>
              <span className="text-white/50">치명 <b className="text-white">{(ch.derived.crit * 100).toFixed(0)}%</b></span>
              <span className="text-white/50">전투력 <b className="text-gold-300">{fmt(ch.derived.power)}</b></span>
            </div>
            {ch.freePoints > 0 && <button className="btn btn-gold w-full mt-2 text-xs" onClick={() => setTab("character")}>능력치 포인트 {ch.freePoints} 배분하기</button>}
          </div>
          <div className="panel p-3 flex-1 min-h-0 flex flex-col">
            <div className="text-xs text-white/50 mb-2">이 지역의 모험가 ({players.length})</div>
            <div className="space-y-1 overflow-y-auto scroll-thin text-sm">
              {players.map((p) => (
                <div key={p.id} className="flex justify-between"><span>{p.name}</span><span className="text-white/40 text-xs">Lv.{p.level} · {p.doing}</span></div>
              ))}
            </div>
          </div>
        </aside>

        {/* 가운데: 월드 */}
        <main className="flex-1 relative min-w-0">
          <PhaserView sync={sync} />
          <div className="absolute top-2 left-2 panel px-3 py-1.5 text-xs leading-tight lg:hidden max-w-[48%]">
            <b className="block truncate">{zone.name}</b><span className="text-aether-300 block truncate">{doing}</span>
          </div>
          {ch.activity && (
            <button className="absolute top-2 right-2 btn btn-gold text-xs" onClick={() => claimNow(true)} data-testid="claim">{fightingBoss ? "피해 반영" : "보상 받기"} ({dur(pending)})</button>
          )}
          {fightingBoss && boss?.boss && (
            <button className="absolute top-12 left-1/2 -translate-x-1/2 w-[min(420px,80%)] panel px-3 py-1.5 text-xs" onClick={() => setTab("boss")}>
              <div className="flex justify-between"><b>{WORLD_BOSS_MAP[boss.boss.bossId]?.name}</b><span>{((boss.boss.hp / boss.boss.maxHp) * 100).toFixed(1)}%</span></div>
              <Bar value={boss.boss.hp} max={boss.boss.maxHp} color="linear-gradient(90deg,#c0392b,#ff6b5a)" />
            </button>
          )}
          {ch.bossRewardsPending > 0 && !tab && (
            <button className="absolute top-12 right-2 btn btn-gold text-xs animate-pulse" onClick={() => setTab("boss")}>🐉 보스 보상 {ch.bossRewardsPending}</button>
          )}
          {!ch.activity && (
            <button className="absolute top-16 left-1/2 -translate-x-1/2 btn btn-gold animate-pulse whitespace-nowrap" onClick={() => setTab("activity")} data-testid="choose-activity">사냥터를 골라 모험을 시작하세요</button>
          )}
          <FxToggle />
          <SoundToggle />
          <Chat />
        </main>

        {/* 오른쪽: 퀘스트 · 미션 */}
        <aside className="hidden md:block w-72 p-3 z-10 overflow-y-auto scroll-thin">
          <div className="panel p-3">
            <div className="panel-title text-sm mb-2">오늘의 퀘스트</div>
            <QuestList />
          </div>
          <button className="panel p-3 mt-3 w-full text-left hover:border-gold-400" onClick={() => setTab("sales")}>
            <div className="panel-title text-sm">SALES QUEST</div>
            <div className="text-xs text-white/60 mt-1">친구 초대 · 검증된 구매로 SP 를 적립합니다</div>
          </button>
        </aside>

        {/* 메뉴 패널 */}
        {tab && (
          <div className="absolute inset-0 z-30 bg-black/40 flex items-center justify-center p-2 sm:p-6 short:p-1" onClick={() => setTab(null)}>
            <div className="w-full max-w-3xl h-full max-h-[85vh] short:max-h-none flex" onClick={(e) => e.stopPropagation()}>
              <Panel title={TABS.find((t) => t.id === tab)!.label} onClose={() => setTab(null)} className="w-full">
                {tab === "activity" && <ActivityPanel />}
                {tab === "character" && <CharacterPanel />}
                {tab === "skill" && <SkillPanel />}
                {tab === "bag" && <InventoryPanel />}
                {tab === "craft" && <CraftPanel />}
                {tab === "shop" && <ShopPanel />}
                {tab === "dungeon" && <DungeonPanel />}
                {tab === "arena" && <ArenaPanel />}
                {tab === "pet" && <PetPanel />}
                {tab === "boss" && <BossPanel />}
                {tab === "guild" && <GuildPanel />}
                {tab === "wallet" && <WalletPanel />}
                {tab === "sales" && <SalesPanel />}
                {tab === "rank" && <RankPanel />}
                {tab === "activity" && <div className="md:hidden mt-4"><div className="panel-title text-sm mb-2">오늘의 퀘스트</div><QuestList /></div>}
              </Panel>
            </div>
          </div>
        )}
      </div>

      {/* 하단 메뉴 */}
      <nav className="flex overflow-x-auto scroll-thin bg-ink-900/95 border-t border-gold-500/20 z-10" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(tab === t.id ? null : t.id)} data-testid={`tab-${t.id}`}
            className={`relative flex-1 min-w-[68px] short:min-w-[92px] py-2 short:py-1 flex flex-col short:flex-row items-center justify-center gap-0.5 short:gap-1 text-[11px] ${tab === t.id ? "text-gold-300" : "text-white/60 hover:text-white"}`}>
            <Pix name={`tab_${t.id}`} alt="" emoji={<span className="text-lg leading-none">{t.icon}</span>} size={22} /><span className="whitespace-nowrap">{t.label}</span>
            {t.id === "skill" && (ch?.combatSkills.free ?? 0) > 0 && <span className="absolute top-1 right-3 w-2 h-2 rounded-full bg-red-500" data-testid="skill-dot" />}
          </button>
        ))}
      </nav>
      <SummaryModal />
      <EnhanceDialog />
    </div>
  );
}

function Chat() {
  const chat = useGame((s) => s.chat);
  const inGuild = !!useGame((s) => s.ch?.guild);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [channel, setChannel] = useState<ChatChannel>("zone");
  const ch = inGuild ? channel : "zone";
  return (
    <div className="absolute left-2 bottom-2 w-[min(360px,calc(100%-16px))]">
      {open && (
        <div className="panel p-2 mb-1 max-h-48 overflow-y-auto scroll-thin text-xs space-y-0.5">
          {chat.length === 0 && <div className="text-white/40">같은 지역 모험가{inGuild ? " · 길드원" : ""}과 대화할 수 있습니다.</div>}
          {chat.map((c, i) => <div key={i}>{c.channel === "guild" && <span className="text-green-300">[길드] </span>}<b className={c.channel === "guild" ? "text-green-200" : "text-aether-300"}>{c.from}</b> <span className="text-white/85">{c.text}</span></div>)}
        </div>
      )}
      <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { sendChat(text, ch); setText(""); setOpen(true); } }}>
        <button type="button" className="btn btn-dark text-xs" onClick={() => setOpen(!open)}>💬</button>
        {open && inGuild && <button type="button" className={`btn text-xs ${ch === "guild" ? "btn-gold" : "btn-dark"}`} onClick={() => setChannel(ch === "guild" ? "zone" : "guild")}>{ch === "guild" ? "길드" : "지역"}</button>}
        {open && <input className="flex-1 rounded-lg bg-ink-800/90 border border-white/10 px-2 text-sm" value={text} onChange={(e) => setText(e.target.value)} maxLength={120} placeholder={ch === "guild" ? "길드 채팅" : "지역 채팅"} />}
      </form>
    </div>
  );
}

/** 이펙트 품질 전환 (저사양 기기 · 멀미 방지) */
function FxToggle() {
  const [q, setQ] = useState<FxQuality>(loadFxQuality);
  const next = q === "high" ? "low" : "high";
  return (
    <button
      className="absolute bottom-2 right-2 panel px-2 py-1 text-[11px] text-white/70 hover:text-white"
      onClick={() => { saveFxQuality(next); setQ(next); }}
      title="화면 흔들림 · 번쩍임 · 입자 수를 조절합니다"
      data-testid="fx-toggle"
    >
      ✨ 이펙트 {q === "high" ? "높음" : "낮음"}
    </button>
  );
}

/** 배경음 · 효과음 켜기/끄기 */
function SoundToggle() {
  const [m, setM] = useState(isMuted);
  return (
    <button
      className="absolute bottom-2 right-28 panel px-2 py-1 text-[11px] text-white/70 hover:text-white"
      onClick={() => { setMuted(!m); setM(!m); }}
      aria-pressed={!m}
      data-testid="sound-toggle"
    >
      {m ? "🔇 소리 끔" : "🔊 소리 켬"}
    </button>
  );
}
