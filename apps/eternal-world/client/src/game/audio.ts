// 배경음 (ACE-Step 으로 만든 mp3, 반복) + 효과음 (WebAudio 합성, 파일 없음). 음소거는 이 기기에만 저장
type Bgm = "field" | "boss";
const KEY = "ew_mute";
const BGM_VOL = 0.35;

let muted = localStorage.getItem(KEY) === "1";
let want: Bgm | null = null;
let el: HTMLAudioElement | null = null;
let ctx: AudioContext | null = null;

function play() {
  if (muted || !want) { el?.pause(); return; }
  const src = `/audio/bgm_${want}.mp3`;
  if (!el) { el = new Audio(); el.loop = true; el.volume = BGM_VOL; }
  if (!el.src.endsWith(src)) el.src = src;
  el.play().catch(() => { /* 브라우저 자동재생 차단: 첫 클릭 때 다시 시도 */ });
}
addEventListener("pointerdown", () => { void ctx?.resume(); play(); });

export function setBgm(b: Bgm) { want = b; play(); }
export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  localStorage.setItem(KEY, m ? "1" : "0");
  play();
}

/** 짧은 음 하나: 주파수가 from → to 로 미끄러지며 줄어든다 */
function tone(from: number, to: number, dur: number, type: OscillatorType, vol: number, delay = 0) {
  if (muted) return;
  ctx ??= new AudioContext();
  if (ctx.state !== "running") return; // 사용자가 화면을 누르기 전에는 소리를 내지 않는다
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur);
}

export const sfx = {
  hit: (crit: boolean) => tone(crit ? 320 : 220, 70, crit ? 0.16 : 0.1, "square", crit ? 0.07 : 0.045),
  kill: () => { tone(520, 260, 0.12, "triangle", 0.06); tone(780, 390, 0.14, "triangle", 0.05, 0.06); },
  gather: () => tone(880, 1320, 0.08, "sine", 0.05),
  slam: () => { tone(110, 40, 0.35, "sawtooth", 0.09); tone(70, 35, 0.45, "sine", 0.12, 0.02); },
  levelUp: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.22, "triangle", 0.07, i * 0.09)),
};
