"use client";
import { useEffect, useRef } from "react";
import s from "./review.module.css";

/**
 * 제품 소개 칸의 배경 영상(소리 없음, 반복 재생).
 *  - CREAM_VIDEO: 제품 패키지 사진 자리 / NECK_VIDEO: 제품 소개 제목 영역 배경
 *  - 화면 가까이 왔을 때만 영상을 받는다(첫 화면 로딩에 영향 없음)
 *  - 영상 소리는 항상 끈다(사이트 배경 음악과 겹치지 않게)
 *  - 데이터 절약·'동작 줄이기' 설정에서는 정지 화면만 보여 준다
 *  - 화면에서 벗어나면 멈춘다
 */
type Props = { pc: string; mobile: string; poster: string; label: string; className?: string };

export const CREAM_VIDEO: Props = { pc: "/media/video/cream-720.mp4", mobile: "/media/video/cream-480.mp4", poster: "/media/video/cream-poster.webp", label: "UNI&CORE 1ST BIRTHDAY CREAM 50g 제품 영상" };
export const NECK_VIDEO: Props = { pc: "/media/video/neck-720.mp4", mobile: "/media/video/neck-540.mp4", poster: "/media/video/neck-poster.webp", label: "퍼스트 벌스데이 크림 목주름 케어 후기 이벤트 영상" };

export default function ProductVideo({ pc, mobile, poster, label, className }: Props = CREAM_VIDEO) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const v = ref.current; if (!v) return;
    const saveData = (navigator as unknown as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saveData || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const src = window.matchMedia("(min-width: 900px)").matches ? pc : mobile;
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
  }, [pc, mobile]);
  return (
    <div className={className ?? s.productVideo}>
      <video ref={ref} muted loop playsInline preload="none" poster={poster} tabIndex={-1} disablePictureInPicture
        aria-label={label} />
    </div>
  );
}
