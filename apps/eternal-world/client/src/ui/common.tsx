import { useState, type ReactNode } from "react";
import { ITEMS, RARITY_MAP, type Rarity, type GearStats } from "../../../shared/data";

export const fmt = (n: number) => Math.floor(n).toLocaleString("ko-KR");
export const dur = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}시간 ${m}분` : m ? `${m}분 ${s % 60}초` : `${s}초`;
};

export function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  return <div className="bar"><i style={{ width: `${Math.min(100, (value / Math.max(1, max)) * 100)}%`, background: color }} /></div>;
}

export function Panel({ title, children, onClose, className = "" }: { title: string; children: ReactNode; onClose?: () => void; className?: string }) {
  return (
    <div className={`panel pop flex flex-col ${className}`}>
      <div className="flex items-center justify-between px-4 pt-3 pb-2 short:pt-1 short:pb-1 border-b border-white/5">
        <h2 className="panel-title text-base font-bold">{title}</h2>
        {onClose && <button className="text-white/50 hover:text-white text-xl leading-none px-2" onClick={onClose} aria-label="닫기">×</button>}
      </div>
      <div className="p-4 short:p-2 overflow-y-auto scroll-thin flex-1">{children}</div>
    </div>
  );
}

export function RarityName({ itemId, rarity, enhance = 0 }: { itemId: string; rarity: Rarity; enhance?: number }) {
  const r = RARITY_MAP[rarity];
  return <span style={{ color: r.color }} className="font-bold">{enhance > 0 && <span className="text-gold-300">+{enhance} </span>}{ITEMS[itemId]?.name ?? itemId}</span>;
}

export function statLine(s: GearStats) {
  const out: string[] = [];
  if (s.atk) out.push(`공격 +${s.atk}`);
  if (s.def) out.push(`방어 +${s.def}`);
  if (s.hp) out.push(`HP +${s.hp}`);
  if (s.crit) out.push(`치명 +${(s.crit * 100).toFixed(1)}%`);
  return out.join(" · ");
}

/** 픽셀 아이콘 /sprites/<name>.png (tools/pixelcore/icons.py). 그림이 없으면 이모지. */
export function Pix({ name, alt, emoji, size }: { name: string; alt: string; emoji: ReactNode; size: number }) {
  const [bad, setBad] = useState(false);
  if (bad) return <>{emoji}</>;
  return <img src={`/sprites/${name}.png`} alt={alt} onError={() => setBad(true)} className="inline-block align-middle" style={{ width: size, height: size, imageRendering: "pixelated" }} />;
}

export function ItemIcon({ itemId, rarity, size = 40 }: { itemId: string; rarity?: Rarity; size?: number }) {
  const c = rarity ? RARITY_MAP[rarity].color : "#5a6388";
  const item = ITEMS[itemId];
  return (
    <div className="rounded-lg grid place-items-center shrink-0" style={{ width: size, height: size, background: `radial-gradient(circle at 50% 35%, ${c}33, #121522)`, border: `1px solid ${c}88`, fontSize: size * 0.5 }}>
      {item ? <Pix name={`item_${itemId}`} alt={item.name} emoji={item.icon} size={size * 0.8} /> : "❔"}
    </div>
  );
}
