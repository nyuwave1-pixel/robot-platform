/** 전투 스킬 화면. 배우기 · 초기화는 서버가 검사하고, 효과 수치는 shared/data 의 같은 식으로 보여 준다. */
import { useState } from "react";
import { COMBAT_SKILLS, COMBAT_SKILL_MAX, CombatSkillDef, HEAL_THRESHOLD, combatSkillValue } from "../../../shared/data";
import { charAction, useGame } from "../store";
import { Pix, fmt } from "./common";

const pct = (v: number) => `${(Math.round(v * 1000) / 10).toString()}%`;

/** 레벨 L 일 때 효과 문장 */
export function skillEffect(s: CombatSkillDef, level: number) {
  const v = combatSkillValue(s, level);
  switch (s.kind) {
    case "strike": return `${s.cooldown}초마다 피해 ×${v.toFixed(2)}`;
    case "heal": return `체력 ${pct(HEAL_THRESHOLD)} 아래에서 최대 체력 ${pct(v)} 회복 · ${s.cooldown}초 대기`;
    case "atk": return `공격력 +${pct(v)}`;
    case "def": return `방어력 +${pct(v)}`;
    case "hp": return `최대 체력 +${pct(v)}`;
    case "crit": return `치명타 +${pct(v)}p`;
    case "speed": return `공격 속도 +${pct(v)}`;
  }
}

export function SkillPanel() {
  const ch = useGame((s) => s.ch)!;
  const [busy, setBusy] = useState(false);
  const cs = ch.combatSkills;
  const mine = COMBAT_SKILLS.filter((s) => s.classId === ch.classId);
  const learn = async (s: CombatSkillDef) => {
    setBusy(true);
    await charAction("/skills/learn", { skillId: s.id }, `${s.icon} ${s.name} Lv.${(cs.levels[s.id] ?? 0) + 1}`);
    setBusy(false);
  };
  const reset = async () => {
    if (!confirm(`스킬을 모두 초기화하고 포인트 ${cs.used}개를 돌려받습니다. ${fmt(cs.resetCost)} 골드가 듭니다. 계속할까요?`)) return;
    setBusy(true);
    await charAction("/skills/reset", undefined, "스킬을 초기화했습니다");
    setBusy(false);
  };
  return (
    <div className="space-y-3" data-testid="skill-view">
      <div className="flex items-center gap-3 rounded-xl bg-ink-800 px-4 py-3">
        <div className="text-3xl">📘</div>
        <div className="flex-1">
          <div className="text-[11px] text-white/50">남은 스킬 포인트</div>
          <b className="text-lg" data-testid="skill-free">{cs.free}</b> <span className="text-xs text-white/45">/ {cs.points} (2레벨마다 1)</span>
        </div>
        <button className="btn btn-dark text-xs" disabled={busy || cs.used <= 0 || ch.gold < cs.resetCost} onClick={reset} data-testid="skill-reset">
          초기화 <span className="text-gold-300">{fmt(cs.resetCost)}G</span>
        </button>
      </div>
      <p className="text-[11px] text-white/45">스킬은 사냥 · 던전 · 월드 보스 전투에서 자동으로 발동합니다. 배우기 전까지의 방치 시간은 예전 능력치로 먼저 정산됩니다.</p>
      <div className="grid sm:grid-cols-2 gap-2">
        {mine.map((s) => {
          const lv = cs.levels[s.id] ?? 0;
          const locked = ch.level < s.reqLevel;
          const max = lv >= COMBAT_SKILL_MAX;
          const active = s.kind === "strike" || s.kind === "heal";
          return (
            <div key={s.id} className={`rounded-xl p-3 border ${lv > 0 ? "border-aether-400/50 bg-aether-500/10" : "border-white/10 bg-ink-800"} ${locked ? "opacity-60" : ""}`} data-testid="skill-card">
              <div className="flex items-center gap-3">
                <div className="text-2xl w-11 h-11 grid place-items-center rounded-lg bg-black/30"><Pix name={`skill_${s.id}`} alt={s.name} emoji={s.icon} size={32} /></div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <b>{s.name}</b>
                    <span className={`text-[10px] px-1.5 rounded ${active ? "bg-red-500/25 text-red-200" : "bg-white/10 text-white/60"}`}>{active ? "자동 발동" : "패시브"}</span>
                    <span className="text-xs text-white/50" data-testid="skill-level">Lv.{lv}/{COMBAT_SKILL_MAX}</span>
                  </div>
                  <div className="text-[11px] text-white/50">{s.desc}</div>
                </div>
              </div>
              <div className="mt-2 text-xs">
                {lv > 0 && <div className="text-aether-300">현재: {skillEffect(s, lv)}</div>}
                {!max && <div className="text-white/55">{lv > 0 ? "다음" : "Lv.1"}: {skillEffect(s, lv + 1)}</div>}
              </div>
              <button
                className="btn btn-gold w-full text-xs mt-2"
                disabled={busy || locked || max || cs.free <= 0}
                onClick={() => learn(s)}
                data-testid={`skill-learn-${s.id}`}
              >
                {locked ? `Lv.${s.reqLevel} 부터` : max ? "최대 레벨" : lv > 0 ? "레벨 올리기" : "배우기"}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
