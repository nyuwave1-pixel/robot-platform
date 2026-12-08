"use client";
import { useEffect, useRef } from "react";
import s from "./review.module.css";

/**
 * 제품 소개 칸의 제품 영상(소리 없음, 반복 재생). 제품 패키지 사진 자리를 대신한다.
 *  - 화면 가까이 왔을 때만 영상을 받는다(첫 화면 로딩에 영향 없음)
 *  - 휴대폰: 480p(약 2.7MB) / PC: 720p(약 5.3MB)
 *  - 데이터 절약·'동작 줄이기' 설정에서는 정지 화면만 보여 준다
 *  - 화면에서 벗어나면 멈춘다
 */
export default function ProductVideo() {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const v = ref.current; if (!v) return;
    const saveData = (navigator as unknown as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saveData || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const src = window.matchMedia("(min-width: 900px)").matches ? "/media/video/cream-720.mp4" : "/media/video/cream-480.mp4";
    v.muted = true;
    let visible = false;
    const play = () => { if (visible) void v.play().catch(() => {}); };
    v.addEventListener("loadeddata", play);
    if (!("IntersectionObserver" in window)) { visible = true; v.src = src; play(); return () => v.removeEventListener("loadeddata", play); }
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) { if (!v.src) v.src = src; play(); } else v.pause();
    }, { rootMargin: "200px 0px", threshold: 0 });
    io.observe(v);
    return () => { io.disconnect(); v.removeEventListener("loadeddata", play); };
  }, []);
  return (
    <div className={s.productVideo}>
      <video ref={ref} muted loop playsInline preload="none" poster="/media/video/cream-poster.webp" tabIndex={-1} disablePictureInPicture
        aria-label="UNI&CORE 1ST BIRTHDAY CREAM 50g 제품 영상" width={1280} height={720} />
    </div>
  );
}
