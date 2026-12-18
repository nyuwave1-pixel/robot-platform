import { useState } from "react";
import { api, session } from "../api";
import { act, loadMe, useGame } from "../store";

/** 첫 화면: 게스트로 바로 시작 · 게스트 코드로 이어하기 · (연결되면) 비트파크 로그인 */
export default function Login() {
  const meta = useGame((s) => s.meta);
  const [mode, setMode] = useState<"start" | "resume">("start");
  const [code, setCode] = useState("");
  const [pass, setPass] = useState("");
  const ref = new URLSearchParams(location.search).get("ref") ?? "";
  const saved = session.guest();

  const startGuest = async () => {
    const r = await act(() => api("POST", "/auth/guest", { referralCode: ref || undefined }));
    if (!r) return;
    session.set(r.token);
    session.saveGuest(r.guestCode, r.guestSecret);
    await loadMe();
  };
  const resume = async (c = code.trim().toUpperCase(), s = pass.trim()) => {
    const r = await act(() => api("POST", "/auth/login", { code: c, secret: s }));
    if (!r) return;
    session.set(r.token);
    await loadMe();
  };

  return (
    <div className="h-full overflow-y-auto grid place-items-center p-4" style={{ background: "radial-gradient(ellipse at 50% 20%, #2a3a6a 0%, #0b0d14 65%)" }}>
      <div className="w-full max-w-md text-center">
        <div className="mb-2 text-gold-400 text-xs tracking-[.4em]">BITPARK PRESENTS</div>
        <h1 className="font-display text-4xl sm:text-5xl font-extrabold text-transparent bg-clip-text" style={{ backgroundImage: "linear-gradient(180deg,#fff3c4,#f7c75b 55%,#b07d12)" }}>ETERNAL WORLD</h1>
        <p className="mt-3 text-white/70 text-sm">접속하지 않아도 모험은 계속됩니다.<br />사냥 · 채집 · 제작으로 성장하고 GP 를 모으세요.</p>

        <div className="panel mt-8 p-5 text-left">
          {mode === "start" ? (
            <>
              {saved && (
                <button className="btn btn-gold w-full mb-3 py-3 text-base" onClick={() => resume(saved.code, saved.secret)}>이 기기의 모험 이어하기 ({saved.code})</button>
              )}
              <button className={`btn ${saved ? "btn-dark" : "btn-gold"} w-full py-3 text-base`} onClick={startGuest} data-testid="start-guest">새 모험 시작 (게스트)</button>
              {ref && <p className="mt-2 text-xs text-aether-300">추천 코드 {ref} 로 가입합니다</p>}
              <button className="btn btn-dark w-full mt-3" onClick={() => setMode("resume")}>게스트 코드로 이어하기</button>
              <div className="mt-4 rounded-lg border border-white/10 p-3 text-xs text-white/60 leading-relaxed">
                <b className="text-white/80">비트파크 회원 로그인</b> — {meta?.bitparkLogin ? "비트파크 포털에서 게임을 열면 자동으로 로그인됩니다." : "비트파크 서버 토큰 연결 전이라 지금은 게스트로 플레이합니다. 연결되면 진행을 회원 계정으로 옮길 수 있습니다."}
              </div>
            </>
          ) : (
            <>
              <label className="text-xs text-white/60">게스트 코드 (6자리)</label>
              <input className="w-full mt-1 mb-3 rounded-lg bg-ink-800 border border-white/10 px-3 py-2 tracking-widest uppercase" value={code} onChange={(e) => setCode(e.target.value)} maxLength={6} />
              <label className="text-xs text-white/60">비밀값 (32자리)</label>
              <input className="w-full mt-1 mb-4 rounded-lg bg-ink-800 border border-white/10 px-3 py-2 font-mono text-xs" value={pass} onChange={(e) => setPass(e.target.value)} maxLength={32} />
              <div className="flex gap-2">
                <button className="btn btn-dark flex-1" onClick={() => setMode("start")}>뒤로</button>
                <button className="btn btn-gold flex-1" onClick={() => resume()}>이어하기</button>
              </div>
            </>
          )}
        </div>
        <p className="mt-6 text-[11px] text-white/35">모든 전투 · 보상은 서버에서 계산됩니다. 그래픽은 이 게임을 위해 코드로 그린 것입니다.</p>
      </div>
    </div>
  );
}
