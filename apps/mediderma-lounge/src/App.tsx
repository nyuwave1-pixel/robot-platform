import { Component, useEffect, type ReactNode } from "react";
import { applyPendingInvite } from "./store/invite";
import { useUI } from "./store/ui";
import { useGame } from "./store/game";
import { setAudioSettings, setScene } from "./audio/sound";
import { Create, Intro, Splash } from "./ui/Screens";
import { World } from "./three/World";
import { Hud } from "./ui/Hud";
import { PanelHost } from "./ui/Panels";
import { CarePanel } from "./ui/CarePanel";
import { Tweaks } from "./ui/Tweaks";
import { applyDeepLink } from "./ui/Events";
import { useT } from "./i18n";

/** WebGL 미지원·렌더 오류 시에도 흰 화면 대신 안내와 복구 버튼을 보여 준다. */
class Boundary extends Component<{ children: ReactNode }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: Error) { return { err: e?.message ?? "error" }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-cream p-6 text-center">
        
        <p className="text-lg font-black text-ink">문제가 발생했어요 · Something went wrong</p>
        <p className="max-w-sm text-xs text-ink/60">브라우저가 WebGL(3D)을 지원하는지 확인한 뒤 다시 시도해 주세요. 저장된 진행도는 유지됩니다.</p>
        <p className="max-w-sm break-all text-[10px] text-ink/35">{this.state.err}</p>
        <button className="btn-primary" onClick={() => location.reload()}>새로고침 · Reload</button>
      </div>
    );
  }
}

export function App() {
  const screen = useUI((s) => s.screen);
  const mode = useUI((s) => s.mode);
  // 초대 링크로 들어온 기존 플레이어
  const t = useT();
  useEffect(() => { if (screen === "game") { applyPendingInvite(); void applyDeepLink(t); } }, [screen, t]);
  // 화면에 맞는 배경음악·환경음
  const world = useUI((s) => s.world);
  const sound = useGame((s) => s.settings.sound ?? true);
  const music = useGame((s) => s.settings.music ?? 0.8);
  useEffect(() => { setAudioSettings(sound, music); }, [sound, music]);
  const caring = useUI((s) => s.care !== null);
  useEffect(() => { setScene(screen !== "game" ? "lounge" : caring ? "care" : world === "plaza" ? "plaza" : "lounge"); }, [screen, world, caring]);
  return (
    <Boundary>
      <div className="fixed inset-0 overflow-hidden bg-cream font-sans text-ink">
        {screen === "splash" && <Splash />}
        {screen === "intro" && <Intro />}
        {screen === "create" && <Create />}
        {screen === "game" && (
          <>
            <World />
            <Hud />
            {mode === "care" && <CarePanel />}
            <PanelHost />
            <Tweaks />
          </>
        )}
      </div>
    </Boundary>
  );
}
