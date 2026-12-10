import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { api, session } from "./api";
import { initBitpark } from "./platform";
import { loadMe, loadMeta, selectCharacter, toast, useGame } from "./store";
import Login from "./ui/Login";
import CharacterSelect from "./ui/CharacterSelect";
import GameScreen from "./ui/GameScreen";
import Admin from "./ui/Admin";

function App() {
  const me = useGame((s) => s.me);
  const charId = useGame((s) => s.charId);
  const t = useGame((s) => s.toast);
  const [ready, setReady] = useState(false);
  const [admin, setAdmin] = useState(location.hash === "#admin");

  useEffect(() => {
    const onHash = () => setAdmin(location.hash === "#admin");
    window.addEventListener("hashchange", onHash);
    loadMeta().catch(() => {});
    // 비트파크 포털 안에서 열리면 포털이 보낸 토큰으로 로그인
    initBitpark(async (bpToken) => {
      try {
        const r = await api("POST", "/auth/bitpark", { token: bpToken });
        session.set(r.token);
        await loadMe();
      } catch { /* 연결 전이면 게스트로 계속 */ }
    });
    (async () => {
      if (session.token) {
        try {
          const m = await loadMe();
          const last = localStorage.getItem("ew-char");
          if (last && m.characters.some((c) => c.id === last)) await selectCharacter(last);
        } catch { session.clear(); }
      }
      setReady(true);
    })();
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  let screen;
  if (admin) screen = <Admin />;
  else if (!ready) screen = <div className="h-full grid place-items-center font-display text-gold-400 tracking-widest">ETERNAL WORLD</div>;
  else if (!me) screen = <Login />;
  else if (!charId) screen = <CharacterSelect />;
  else screen = <GameScreen />;

  return (
    <>
      {screen}
      {t && (
        <div key={t.id} className={`fixed top-16 left-1/2 -translate-x-1/2 z-[60] pop rounded-full px-4 py-2 text-sm font-bold shadow-lg ${t.kind === "err" ? "bg-red-600/95" : "bg-ink-700/95 border border-gold-500/40"}`} onClick={() => toast("")}>{t.text}</div>
      )}
    </>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
