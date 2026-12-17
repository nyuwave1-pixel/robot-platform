/** SPLASH · GAME INTRO · CHARACTER CREATION */
import { Suspense, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { ContactShadows, OrbitControls } from "@react-three/drei";
import { EYE_COLORS, EYE_SHAPES, FACE_SHAPES, HAIR_COLORS, LOOK_PRESETS, SKIN_TONES } from "../data/game";
import { applyPendingInvite } from "../store/invite";
import { useL } from "../i18n";
import { DEFAULT_LOOK, useGame, type Look } from "../store/game";
import { useUI } from "../store/ui";
import { useT } from "../i18n";
import { HOME_PLATFORM, onHomePlatform } from "../platform";
import { usePlatformStatus } from "../platform/status";
import { AccountLinkBox, TransferClaim } from "./Cloud";
import { bodyDims, Character, styleNow, type Anim } from "../three/Character";
import { Icon, type IconName } from "./Icon";

export function Splash() {
  const [claim, setClaim] = useState(false);
  const t = useT();
  const started = useGame((s) => s.started);
  const name = useGame((s) => s.name);
  const set = useUI((s) => s.set);
  const [video, setVideo] = useState(true);
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-[#fde7ee] via-cream to-[#f3e6ff] px-6 text-center">
      {/* 타이틀 영상 (Blender 렌더, tools/blender/render_intro.py). 못 불러오면 그라데이션 배경만 보인다 */}
      {video && (
        <video className="pointer-events-none absolute inset-0 h-full w-full object-cover" src="./video/intro.mp4" poster="./video/intro.jpg" autoPlay muted loop playsInline onError={() => setVideo(false)} />
      )}
      {video && <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/55 via-white/35 to-white/75" />}
      <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-pink-soft/70 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-16 h-80 w-80 rounded-full bg-lav/70 blur-3xl" />
      <div className="relative h-[min(14rem,30vh)] w-[min(14rem,30vh)] sm:h-[min(16rem,32vh)] sm:w-[min(16rem,32vh)]">
        <Preview look={useGame.getState().look} growth={started ? useGame.getState().stage : 1} rank={started && !useGame.getState().look.hideRank ? useGame.getState().rank : 0} auto />
      </div>
      <p className="relative mt-2 text-[13px] font-semibold tracking-[0.35em] text-gold">UNI&CORE × DERMA HOME</p>
      <h1 className="relative mt-2 text-4xl font-black tracking-tight text-ink sm:text-6xl">BEAUTY <span className="text-pink-deep">LIFE</span></h1>
      <p className="relative mt-3 text-center text-xs font-semibold tracking-[0.12em] text-ink/60 sm:text-sm sm:tracking-[0.2em]">
        <span className="whitespace-nowrap">뷰티 라이프</span>
        <span className="hidden sm:inline"> · </span>
        <br className="sm:hidden" />
        <span className="whitespace-nowrap">BEAUTY GROWTH · BEAUTY SOCIAL</span>
      </p>
      <div className="relative mt-8 flex w-full max-w-xs flex-col gap-3">
        {started && (
          <button className="btn-primary" onClick={() => set({ screen: "game" })}>{t("splash.continue", { name })}</button>
        )}
        <button className={started ? "btn-ghost" : "btn-primary"} onClick={() => set({ screen: "intro" })}>{t("splash.new")}</button>
      </div>
      {/* 비트파크 계정에 저장된 진행이 있으면 바로 불러오기 */}
      <AccountLinkBox compact />
      {/* 다른 기기에서 이어하기 (기기 이전 코드) */}
      {claim ? <TransferClaim onClose={() => setClaim(false)} /> : (
        <button className="relative mt-3 text-[12px] font-bold text-pink-deep underline underline-offset-2" onClick={() => setClaim(true)} data-testid="transfer-open">{t("cloud.claimTitle")}</button>
      )}
      {/* 비트파크 우선: 게임 주소로 바로 들어왔으면 포털에서 플레이하도록 안내 (RP 적립 · 친구와 함께) */}
      {!onHomePlatform() && (
        <a href={HOME_PLATFORM.playUrl()} target="_top" rel="noopener" className="relative mt-4 flex w-full max-w-xs items-center gap-2 rounded-2xl border border-gold/40 bg-white/80 px-3 py-2 text-left shadow-sm" data-testid="home-platform">
          <Icon n="sparkle" className="shrink-0 text-gold" />
          <span className="min-w-0 flex-1 text-[12px] leading-snug text-ink/70"><b className="text-ink">{t("platform.playOn", { name: useGame.getState().settings.lang === "ko" ? HOME_PLATFORM.name.ko : HOME_PLATFORM.name.en })}</b><br />{t("platform.why")}</span>
          <span className="shrink-0 text-xs font-black text-pink-deep">›</span>
        </a>
      )}
      {/* 안내 문구는 흐름 안에 둔다: 화면이 낮으면(휴대폰 · 포털 안 창) 버튼과 겹치지 않게 */}
      <p className="relative mt-6 max-w-md text-[11px] leading-relaxed text-ink/45 sm:text-[12px]">{t("splash.notice")}</p>
    </div>
  );
}

export function Intro() {
  const t = useT();
  const set = useUI((s) => s.set);
  const [i, setI] = useState(0);
  const slides = [1, 2, 3, 4];
  const last = i === slides.length - 1;
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-b from-ink to-[#3a2a33] px-6 text-center text-cream">
      <p className="text-[13px] font-semibold tracking-[0.35em] text-gold">STORY {i + 1} / {slides.length}</p>
      <div className="mt-5 text-6xl text-pink-soft"><Icon n={(["flower", "bottle", "sparkle", "lounge"] as IconName[])[i]} /></div>
      <h2 className="mt-5 max-w-md text-2xl font-bold sm:text-3xl">{t(`intro.${i + 1}.title`)}</h2>
      <p className="mt-4 max-w-md text-sm leading-relaxed text-cream/75">{t(`intro.${i + 1}.body`)}</p>
      <div className="mt-8 flex gap-2">{slides.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? "w-8 bg-pink-deep" : "w-2 bg-cream/30"}`} />)}</div>
      <div className="mt-8 flex w-full max-w-xs gap-3">
        <button className="btn-dark flex-1" onClick={() => set({ screen: "create" })}>{t("common.skip")}</button>
        <button className="btn-primary flex-1" onClick={() => (last ? set({ screen: "create" }) : setI(i + 1))}>{last ? t("intro.start") : t("common.next")}</button>
      </div>
    </div>
  );
}

export function Create() {
  const t = useT();
  // 비트파크에 로그인해 있으면 포털 표시 이름을 처음 이름으로 (바꿀 수 있다)
  const [name, setName] = useState(() => usePlatformStatus.getState().name);
  const [look, setLook] = useState<Look>({ ...DEFAULT_LOOK, body: "signature" }); // 메인 캐릭터(시그니처)로 시작, 언제든 바꿀 수 있다
  const patch = (p: Partial<Look>) => setLook((l) => ({ ...l, ...p }));
  const start = () => {
    useGame.getState().startNew(name, look);
    useUI.setState({ screen: "game", panel: null, mode: "explore", customers: [], care: null });
    applyPendingInvite();
  };
  const L = useL();
  const random = () => {
    const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];
    patch({ skin: pick(SKIN_TONES), hairColor: pick(HAIR_COLORS), eyeColor: pick(EYE_COLORS), hair: pick(["hair-bob", "hair-twin"]), face: pick(FACE_SHAPES), eyes: pick(EYE_SHAPES) });
  };
  return (
    <div className="absolute inset-0 flex flex-col bg-gradient-to-b from-[#fde7ee] to-cream md:flex-row">
      <div className="relative h-[38%] w-full md:h-full md:w-1/2">
        <Preview look={look} growth={1} />
        <p className="absolute left-0 right-0 top-4 text-center text-[13px] font-semibold tracking-[0.3em] text-gold">STAGE 1 · BABY BEAUTY</p>
        <p className="absolute bottom-2 left-0 right-0 text-center text-[13px] text-ink/45">{t("create.rotate")}</p>
      </div>
      <div className="flex-1 overflow-y-auto rounded-t-3xl bg-white/85 p-5 shadow-[0_-8px_30px_rgba(231,154,174,0.25)] backdrop-blur md:rounded-none md:p-10">
        <h2 className="text-2xl font-black text-ink">{t("create.title")}</h2>
        <p className="mt-1 text-sm text-ink/60">{t("create.desc")}</p>
        <label className="mt-5 block text-xs font-bold text-ink/70">{t("create.name")}</label>
        <input
          value={name} maxLength={12} onChange={(e) => setName(e.target.value)} placeholder={t("create.namePh")}
          className="mt-1 w-full rounded-2xl border-2 border-pink-soft bg-white px-4 py-3 text-base font-semibold text-ink outline-none focus:border-pink-deep"
        />
        <div className="mt-4">
          <p className="text-xs font-bold text-ink/70">{t("create.preset")}</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {LOOK_PRESETS.map((p) => (
              <button key={p.id} className="chip" onClick={() => patch(p.look)}>
                <span className="mr-1 inline-block h-3 w-3 rounded-full border border-white align-middle shadow" style={{ background: `linear-gradient(135deg, ${p.look.skin} 50%, ${p.look.hairColor} 50%)` }} />{L(p)}
              </button>
            ))}
            <button className="chip chip-on" onClick={random}>{t("create.random")}</button>
          </div>
        </div>
        <StyleChips body={look.body} onBody={(b) => patch({ body: b })} />
        <Swatches label={t("look.skin")} values={SKIN_TONES} value={look.skin} onPick={(v) => patch({ skin: v })} />
        <Swatches label={t("look.hairColor")} values={HAIR_COLORS} value={look.hairColor} onPick={(v) => patch({ hairColor: v })} />
        <Swatches label={t("look.eyeColor")} values={EYE_COLORS} value={look.eyeColor} onPick={(v) => patch({ eyeColor: v })} />
        <Chips label={t("look.hair")} values={["hair-bob", "hair-twin"]} value={look.hair} onPick={(v) => patch({ hair: v })} render={(v) => t(`hair.${v}`)} />
        <Chips label={t("look.face")} values={[...FACE_SHAPES]} value={look.face} onPick={(v) => patch({ face: v })} render={(v) => t(`face.${v}`)} />
        <Chips label={t("look.eyes")} values={[...EYE_SHAPES]} value={look.eyes} onPick={(v) => patch({ eyes: v })} render={(v) => t(`eyes.${v}`)} />
        <p className="mt-4 text-[13px] leading-relaxed text-ink/45">{t("create.diversity")}</p>
        <button className="btn-primary mt-5 w-full" onClick={start}>{t("create.start")}</button>
      </div>
    </div>
  );
}

export function Preview({ look, growth, auto, rank, anim }: { look: Look; growth: number; auto?: boolean; rank?: number; anim?: Anim }) {
  // 캐릭터 스타일(실사/귀여운)에 따라 키가 달라 화면 구도를 키에 맞춘다
  useGame((s) => s.settings.charStyle);
  const h = bodyDims(growth).height + (rank && rank >= 7 ? 0.12 : 0);
  return (
    <Canvas key={styleNow()} camera={{ fov: 32, position: [0, h * 0.62, h * 2.15 + 0.6] }} dpr={[1, 2]} gl={{ antialias: true, alpha: true }}>
      <hemisphereLight args={["#fff4ee", "#f3d9e0", 1.2]} />
      <directionalLight position={[2, 4, 3]} intensity={1.6} />
      <Suspense fallback={null}>
        <group position={[0, -0.1, 0]}>
          <Character look={look} growth={growth} anim={anim ?? (auto ? "wave" : "idle")} rank={rank} />
          <ContactShadows opacity={0.3} scale={3} blur={2.4} far={2} color="#e79aae" />
        </group>
      </Suspense>
      <OrbitControls enablePan={false} target={[0, h * 0.5, 0]} minDistance={1.2} maxDistance={7} autoRotate={auto} autoRotateSpeed={1.2} maxPolarAngle={1.7} />
    </Canvas>
  );
}

/** 캐릭터 스타일(실사/귀여운 — 기기 설정) · 체형(여/남 — 룩) 선택 */
export function StyleChips({ body, onBody }: { body?: Look["body"]; onBody: (b: "female" | "male" | "signature") => void }) {
  const t = useT();
  const style = useGame((s) => s.settings.charStyle ?? "real");
  return (
    <>
      <Chips label={t("look.style")} values={["real", "chibi"] as ("real" | "chibi")[]} value={style} onPick={(v) => useGame.getState().setSettings({ charStyle: v })} render={(v) => t(`look.style.${v}`)} />
      {style === "real" && body === "signature" && <p className="mt-1 text-[12px] text-ink/50">{t("look.body.sigNote")}</p>}
      {style === "real" && <Chips label={t("look.body")} values={["female", "male", "signature"] as ("female" | "male" | "signature")[]} value={body === "male" || body === "signature" ? body : "female"} onPick={onBody} render={(v) => t(`look.body.${v}`)} />}
    </>
  );
}

export function Swatches({ label, values, value, onPick }: { label: string; values: string[]; value: string; onPick: (v: string) => void }) {
  return (
    <div className="mt-4">
      <p className="text-xs font-bold text-ink/70">{label}</p>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {values.map((v) => (
          <button key={v} aria-label={v} onClick={() => onPick(v)} style={{ background: v }}
            className={`h-9 w-9 rounded-full border-2 transition-transform active:scale-90 ${value === v ? "scale-110 border-pink-deep ring-2 ring-pink-soft" : "border-white shadow"}`} />
        ))}
      </div>
    </div>
  );
}
export function Chips<T extends string>({ label, values, value, onPick, render }: { label: string; values: T[]; value: string; onPick: (v: T) => void; render: (v: T) => string }) {
  return (
    <div className="mt-4">
      <p className="text-xs font-bold text-ink/70">{label}</p>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {values.map((v) => (
          <button key={v} onClick={() => onPick(v)} className={`chip ${value === v ? "chip-on" : ""}`}>{render(v)}</button>
        ))}
      </div>
    </div>
  );
}
