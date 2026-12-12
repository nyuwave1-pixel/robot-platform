import { useState } from "react";
import { CLASSES, CLASS_IDS, type ClassId, MAX_CHARACTERS_PER_ACCOUNT } from "../../../shared/data";
import { api } from "../api";
import { act, loadMe, logout, selectCharacter, useGame } from "../store";

const ICON: Record<ClassId, string> = { warrior: "⚔️", mage: "🔮", ranger: "🏹", assassin: "🗡️" };

export default function CharacterSelect() {
  const me = useGame((s) => s.me)!;
  const [creating, setCreating] = useState(me.characters.length === 0);
  const [name, setName] = useState("");
  const [cls, setCls] = useState<ClassId>("warrior");

  const create = async () => {
    const r = await act(() => api("POST", "/characters", { name: name.trim(), classId: cls }), "캐릭터를 만들었습니다");
    if (!r) return;
    await loadMe();
    await selectCharacter(r.id);
  };

  return (
    <div className="min-h-full p-4 grid place-items-center" style={{ background: "radial-gradient(ellipse at 50% 10%, #26345e 0%, #0b0d14 70%)" }}>
      <div className="w-full max-w-3xl">
        <div className="flex items-center justify-between mb-4">
          <h1 className="font-display text-2xl text-gold-400">{creating ? "새 캐릭터" : "캐릭터 선택"}</h1>
          <button className="btn btn-dark" onClick={logout}>로그아웃</button>
        </div>
        {!creating ? (
          <div className="grid sm:grid-cols-3 gap-3">
            {me.characters.map((c) => (
              <button key={c.id} className="panel p-4 text-left hover:border-gold-400 transition" onClick={() => selectCharacter(c.id)}>
                <div className="text-3xl">{ICON[c.classId as ClassId]}</div>
                <div className="mt-2 font-bold text-lg">{c.name}</div>
                <div className="text-sm text-white/60">{CLASSES[c.classId as ClassId].name} · Lv.{c.level}</div>
                <div className="text-xs text-gold-300 mt-1">전투력 {c.power.toLocaleString()}</div>
                <div className="text-xs text-aether-300 mt-1">{c.activity ? "방치 활동 중" : "휴식 중"}</div>
              </button>
            ))}
            {me.characters.length < MAX_CHARACTERS_PER_ACCOUNT && (
              <button className="panel p-4 grid place-items-center text-white/60 hover:text-white min-h-[150px]" onClick={() => setCreating(true)}>+ 새 캐릭터</button>
            )}
          </div>
        ) : (
          <div className="panel p-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {CLASS_IDS.map((id) => {
                const c = CLASSES[id];
                return (
                  <button key={id} onClick={() => setCls(id)} data-testid={`class-${id}`}
                    className={`rounded-xl p-3 text-left border transition ${cls === id ? "border-gold-400 bg-gold-500/10" : "border-white/10 bg-ink-800 hover:border-white/30"}`}>
                    <div className="text-3xl">{ICON[id]}</div>
                    <div className="font-bold mt-1">{c.name}</div>
                    <div className="text-xs text-white/60 mt-1 leading-snug">{c.desc}</div>
                    <div className="text-[11px] text-white/45 mt-2">HP {c.base.hp} · 공격 {c.base.atk} · 치명 {Math.round(c.base.crit * 100)}%</div>
                  </button>
                );
              })}
            </div>
            <div className="mt-4 flex flex-col sm:flex-row gap-2">
              <input className="flex-1 rounded-lg bg-ink-800 border border-white/10 px-3 py-2" placeholder="캐릭터 이름 (2~12자)" value={name} onChange={(e) => setName(e.target.value)} maxLength={12} data-testid="char-name" />
              {me.characters.length > 0 && <button className="btn btn-dark" onClick={() => setCreating(false)}>취소</button>}
              <button className="btn btn-gold px-6" onClick={create} disabled={name.trim().length < 2} data-testid="create-char">모험 시작</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
