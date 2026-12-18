import { useEffect, useRef } from "react";
import Phaser from "phaser";
import { WorldScene, type WorldSync } from "./WorldScene";

/** Phaser 캔버스. 부모 크기에 맞춰 늘어난다 */
export default function PhaserView({ sync }: { sync: WorldSync }) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<WorldScene | null>(null);
  const last = useRef(sync);
  last.current = sync;

  useEffect(() => {
    const s = new WorldScene();
    const game = new Phaser.Game({
      type: Phaser.AUTO, parent: host.current!, backgroundColor: "#13202a", scene: s,
      scale: { mode: Phaser.Scale.RESIZE, width: "100%", height: "100%" },
      render: { antialias: true, pixelArt: false }, banner: false,
    });
    scene.current = s;
    s.sync(last.current); // 씬이 준비되기 전이면 상태만 기억했다가 create 때 반영
    return () => { scene.current = null; game.destroy(true); };
  }, []);

  useEffect(() => { scene.current?.sync(sync); }, [sync]);
  return <div ref={host} className="absolute inset-0" data-testid="world" />;
}
