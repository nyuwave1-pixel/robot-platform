"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { reviewEvent as E } from "@/data/reviewEvent";
import { product } from "@/data/product";
import { keyIngredients } from "@/data/ingredients";
import { howto } from "@/data/howto";
import { clinical } from "@/data/clinical";
import { track } from "@/lib/track";
import { ApiError, getConfig, lookupReview, photoUrl, reviseReview, type EventConfig, type LookupEntry, type LookupResult, type SubmitResult } from "./api";
import ReviewForm from "./ReviewForm";
import BgMusic from "./BgMusic";
import HeroVideo from "./HeroVideo";
import { getLang, setLang, startTranslator, type Lang } from "./i18n";
import PhotoField, { emptyPhoto, type PhotoState } from "./PhotoField";
import s from "./review.module.css";

const DONE_KEY = "uc-review-done-v1";
const kDate = (iso: string) => new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Seoul" }).format(new Date(iso));
const kDay = (iso: string) => new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Seoul" }).format(new Date(iso));
/** 골드 입자 — 서버·클라이언트가 같은 값을 내도록 순번으로 위치를 정한다 */
const DUST = Array.from({ length: 22 }, (_, i) => ({ left: (i * 37 + 11) % 100, top: (i * 53 + 7) % 100, size: 2 + (i % 4), delay: (i * 0.7) % 9, dur: 9 + (i % 6) * 2 }));

function Reveal({ children, className = "", as: Tag = "div" }: { children: React.ReactNode; className?: string; as?: "div" | "section" | "li" }) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    if (!("IntersectionObserver" in window)) { el.dataset.in = "1"; return; }
    const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { (e.target as HTMLElement).dataset.in = "1"; io.unobserve(e.target); } }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return <Tag ref={ref as any} className={`${s.reveal} ${className}`}>{children}</Tag>;
}

export default function ReviewEvent() {
  const [lang, setLangState] = useState<Lang>("ko");
  // 영어를 고른 방문자에게는 화면 문구를 영어로 바꿔 준다(그리기 전에 적용)
  useLayoutEffect(() => { const l = getLang(); setLangState(l); if (l === "en") return startTranslator(); }, []);
  const [config, setConfig] = useState<EventConfig | null>(null);
  const [loadError, setLoadError] = useState("");
  const [done, setDone] = useState<SubmitResult | null>(null);
  const [formInView, setFormInView] = useState(false);
  const jar = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);

  const load = useCallback(() => {
    setLoadError("");
    getConfig(getLang()).then(setConfig).catch((e: ApiError) => setLoadError(e.message));
  }, []);
  useEffect(() => {
    load();
    try {
      const d = new URLSearchParams(window.location.search).get("d");
      if (d) sessionStorage.setItem("uc-review-dist", d.slice(0, 40));           // 총판 링크(?d=코드) 유입 기억
      const saved = sessionStorage.getItem(DONE_KEY);
      if (saved) setDone(JSON.parse(saved));
    } catch { /* 무시 */ }
  }, [load]);

  // 히어로 제품 3D 패럴랙스 — 포인터(데스크톱)·스크롤(모바일)에 따라 살짝 기울인다
  useEffect(() => {
    const el = jar.current, h = hero.current; if (!el || !h) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0, px = 0, py = 0;
    const apply = () => { raf = 0; const p = Math.min(1, Math.max(0, window.scrollY / (h.offsetHeight || 1))); el.style.setProperty("--ry", `${px * 9}deg`); el.style.setProperty("--rx", `${-py * 6 + p * 10}deg`); el.style.setProperty("--ty", `${p * -46}px`); el.style.setProperty("--sc", `${1 - p * 0.08}`); };
    const req = () => { if (!raf) raf = requestAnimationFrame(apply); };
    const move = (e: PointerEvent) => { if (e.pointerType === "touch") return; px = e.clientX / window.innerWidth - 0.5; py = e.clientY / window.innerHeight - 0.5; req(); };
    window.addEventListener("scroll", req, { passive: true }); window.addEventListener("pointermove", move, { passive: true });
    return () => { window.removeEventListener("scroll", req); window.removeEventListener("pointermove", move); cancelAnimationFrame(raf); };
  }, []);

  // 작성 영역이 보이면 하단 고정 버튼을 숨긴다
  useEffect(() => {
    const el = document.getElementById("write"); if (!el || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([e]) => setFormInView(e.isIntersecting), { threshold: 0.02 });
    io.observe(el);
    return () => io.disconnect();
  }, [config, done]);

  const toForm = (placement: string) => { track("review_cta", { placement }); document.getElementById("write")?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const finish = (r: SubmitResult) => { setDone(r); try { sessionStorage.setItem(DONE_KEY, JSON.stringify(r)); } catch { /* 무시 */ } requestAnimationFrame(() => window.scrollTo({ top: 0 })); };

  if (done) return <Complete result={done} onLookup={() => { try { sessionStorage.removeItem(DONE_KEY); } catch { /* 무시 */ } setDone(null); requestAnimationFrame(() => document.getElementById("lookup")?.scrollIntoView()); }} />;

  const rw = config?.rewards;
  const winnerCount = config?.winnerCount ?? 3;
  const shake = rw ? `${rw.participation.productName}` : E.reward.all.product;
  const open = config?.phase === "OPEN";
  const metrics = clinical.filter((c) => c.verified && c.kind === "instrument");

  return (
    <div className={s.page}>
      <header className={s.top}>
        <a href={E.brandSite} className={s.brand} aria-label="UNI&CORE 1ST BIRTHDAY CREAM 브랜드 페이지로">UNI&amp;CORE</a>
        <span className={s.topRight}>
          <span className={s.lang} role="group" aria-label="Language">
            <button type="button" className={lang === "ko" ? s.langOn : ""} onClick={() => lang !== "ko" && setLang("ko")} aria-pressed={lang === "ko"} lang="ko" data-notranslate>KO</button>
            <button type="button" className={lang === "en" ? s.langOn : ""} onClick={() => lang !== "en" && setLang("en")} aria-pressed={lang === "en"} lang="en" data-notranslate>EN</button>
          </span>
          <a href="#lookup" className={s.topLink}>내 접수 확인</a>
        </span>
      </header>

      {/* 인트로가 하단 고정 버튼보다 위에 오도록 헤더 밖에 둔다 */}
      <BgMusic />

      <main>
        {/* ===== SECTION 01. HERO ===== */}
        <section className={s.hero} ref={hero} aria-labelledby="hero-title">
          <HeroVideo />
          <div className={s.dust} aria-hidden="true">{DUST.map((d, i) => <i key={i} style={{ left: `${d.left}%`, top: `${d.top}%`, width: d.size, height: d.size, animationDelay: `${d.delay}s`, animationDuration: `${d.dur}s` }} />)}</div>
          <div className={s.heroGlow} aria-hidden="true" />
          <div className={s.heroCopy}>
            <p className={s.badge}>{E.hero.badge}</p>
            <h1 id="hero-title" className={s.heroEn}>YOUR SKIN HAS<br />A BIRTHDAY.</h1>
            <p className={s.heroKo}>{E.hero.ko}</p>
            <p className={s.heroProduct}>{E.hero.product}<br /><b>{E.hero.badge}</b></p>
          </div>
          <div className={s.heroGap} ref={jar} aria-hidden="true" />
          <div className={s.heroText}>
            <p className={s.heroLead}>{E.hero.lead}</p>
            <p className={s.heroSub}>{E.hero.sub1}<br />{E.hero.sub2}</p>
            <button type="button" className={s.btnGold} onClick={() => toForm("hero")}>{E.hero.cta}</button>
            {config && config.phase !== "OPEN" && <p className={s.phaseNote}>{config.phase === "UPCOMING" ? `이벤트는 ${config.startDate ? kDay(config.startDate) : "곧"} 시작됩니다.` : "지금은 이벤트 참여 기간이 아닙니다."}</p>}
            {/* 기간 안내: periodNote 가 있으면 날짜 대신 그 문구를 보여 준다(접수 가능 여부는 관리자 설정의 기간을 그대로 따른다) */}
            {open && E.periodNote ? <p className={s.period}>{E.periodNote}</p>
              : config?.endDate && open && <p className={s.period}>{`참여 기간 · ${config.startDate ? `${kDay(config.startDate)} ~ ` : ""}${kDay(config.endDate)}까지`}</p>}
          </div>
        </section>

        {/* ===== SECTION 02. EVENT REWARD ===== */}
        <section className={s.section} aria-labelledby="reward-title">
          <Reveal>
            <p className={s.eyebrow}>EVENT REWARD</p>
            <h2 id="reward-title" className={s.titleEn}>{E.reward.en}</h2>
            <p className={s.titleKo}>{E.reward.ko}</p>
          </Reveal>
          <Reveal>
            <dl className={s.infoBox}>{E.reward.info.map((i) => <div key={i.label}><dt>{i.label}</dt><dd>{i.value}</dd></div>)}</dl>
          </Reveal>
          <div className={s.rewards}>
            <Reveal className={s.rewardGold}>
              <div className={s.rewardNo}>{E.reward.winner.no}</div>
              <p className={s.rewardWho}>{E.reward.winner.who} <b className={s.num}>{winnerCount}</b>명</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className={s.rewardImg} src={product.images.openBox} alt="UNI&CORE 1ST BIRTHDAY CREAM 50g — 골드 패키지 안의 제품" loading="lazy" width={1662} height={946} />
              <h3 className={s.rewardName}>{E.reward.winner.product}</h3>
              <p className={s.rewardNameKo}>{rw && !rw.winner.productName.toUpperCase().includes("BIRTHDAY CREAM") ? rw.winner.productName : E.reward.winner.productKo}{rw && rw.winner.quantity > 1 ? ` × ${rw.winner.quantity}` : ""}</p>
              <ul className={s.rewardNotes}>{E.reward.winner.notes.filter((_, i) => i < 2 || rw?.winnersAlsoGetParticipation !== false).map((n) => <li key={n}>{n}</li>)}</ul>
            </Reveal>
            <Reveal className={s.rewardAll}>
              <div className={s.rewardNo}>{E.reward.all.no}</div>
              <p className={s.rewardWho}>{E.reward.all.who}</p>
              <div className={s.rewardAllMark} aria-hidden="true"><span>100</span><i>%</i><small>참여자 전원</small></div>
              <div className={s.shakeShot}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {/* 영문(미국) 사이트 참여자는 파우더 워시 + 선크림 */}
                {lang === "en"
                  ? <img src="/media/product/us-gift.webp" alt="UNI&CORE 비타씨 엔자임 파우더 워시와 하이드레이팅 래디언스 선크림" loading="lazy" decoding="async" width={650} height={650} />
                  : <img src="/media/product/protein-shake.webp" alt="UNI&CORE 슬림핏 프로틴 쉐이크 고소한 멀티그레인 — 박스와 파우치" loading="lazy" decoding="async" width={650} height={650} />}
              </div>
              <h3 className={s.rewardName}>{shake}</h3>
              <p className={s.rewardNameKo}>{lang === "en" ? "비타씨 엔자임 파우더 워시 1g × 30개입 · 하이드레이팅 래디언스 선크림 SPF50 PA+++ 30ml" : "슬림핏 프로틴 쉐이크 고소한 멀티그레인 · 40g × 10개입"}</p>
              <ul className={s.rewardNotes}>{E.reward.all.notes.map((n) => <li key={n}>{n}</li>)}</ul>
            </Reveal>
          </div>
        </section>

        {/* ===== SECTION 03. HOW TO PARTICIPATE ===== */}
        <section className={`${s.section} ${s.sectionAlt}`} aria-labelledby="guide-title">
          <Reveal>
            <p className={s.eyebrow}>EVENT GUIDE</p>
            <h2 id="guide-title" className={s.titleEn}>{E.guide.en}</h2>
            <p className={s.titleKo}>{E.guide.ko}</p>
          </Reveal>
          <ol className={s.steps}>
            {E.guide.steps.map((st, i) => <Reveal as="li" key={st.no} className={s.stepCard}><span className={s.stepNo}>{String(i + 1).padStart(2, "0")}</span><div><small>{st.no}</small><p>{st.text}</p></div></Reveal>)}
          </ol>
          <Reveal className={s.afterBox}>
            <p className={s.afterTitle}>참여를 완료하시면</p>
            <ul>{E.guide.after.map((a) => <li key={a}>{a}</li>)}</ul>
          </Reveal>
        </section>

        {/* ===== SECTION 04. PRODUCT ===== */}
        <section className={s.section} aria-labelledby="product-title">
          <Reveal>
            <p className={s.eyebrow}>{product.subtitle}</p>
            <h2 id="product-title" className={s.titleEn}>1ST BIRTHDAY CREAM</h2>
            <p className={s.titleKo}>{product.concept}</p>
          </Reveal>
          <Reveal className={s.productShot}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={product.images.closedBox} alt="UNI&CORE 1ST BIRTHDAY CREAM 패키지 — NET WT. 1.76 oz · 50 g" loading="lazy" width={1304} height={1206} />
            <p>{product.brandKo} {product.nameKo} · {product.volume.g}g</p>
          </Reveal>
          <p className={s.keyTitle}>기억할 건 딱 4가지</p>
          <ul className={s.ingredients}>
            {keyIngredients.map((ing) => (
              <Reveal as="li" key={ing.id} className={s.ing}>
                <span className={s.ingIdx}>{ing.index}</span>
                <div>{ing.badge && <span className={s.ingBadge}>{ing.badge}</span>}<h3>{ing.name}</h3><p>{ing.claim1} {ing.claim2}</p>{ing.sub && <small>{ing.sub.map((x) => x.name).join(" · ")}</small>}</div>
              </Reveal>
            ))}
          </ul>
          <Reveal className={s.howto}>
            <h3>사용 방법</h3>
            <p className={s.howtoIntro}>{howto.intro}</p>
            <ol>{howto.steps.map((h) => <li key={h.step}><b>{h.area}</b><span>{h.line1} {h.line2}</span></li>)}</ol>
          </Reveal>
          {metrics.length > 0 && (
            <Reveal className={s.clinical}>
              <div className={s.clinicalRow}>{metrics.map((m) => <div key={m.id}><b className={s.num}>{m.value}<i>{m.unit}</i></b><span>{m.label}</span></div>)}</div>
              <details><summary>인체적용시험 정보 및 유의사항</summary>{metrics.map((m) => <p key={m.id}>· {m.footnote}</p>)}</details>
            </Reveal>
          )}
          <Reveal className={s.center}>
            <button type="button" className={s.btnGold} onClick={() => toForm("product")}>{E.productCta}</button>
            <a className={s.textLink} href={E.brandSite} onClick={() => track("review_brand_link", {})}>제품 이야기 자세히 보기 →</a>
          </Reveal>
        </section>

        {/* ===== REVIEW FORM ===== */}
        <section className={`${s.section} ${s.sectionAlt} ${s.writeSection}`} id="write" aria-labelledby="write-title">
          <p className={s.eyebrow}>WRITE YOUR REVIEW</p>
          <h2 id="write-title" className={s.titleEn}>MY FIRST BIRTHDAY</h2>
          <p className={s.titleKo}>나의 벌스데이 크림 후기 남기기</p>
          {!config && !loadError && <div className={s.stateBox} role="status"><span className={s.spinner} aria-hidden="true" />이벤트 정보를 불러오는 중입니다…</div>}
          {loadError && <div className={s.stateBox} role="alert"><p>{loadError}</p><button type="button" className={s.btnGhost} onClick={load}>다시 불러오기</button></div>}
          {config && !open && (
            <div className={s.stateBox}>
              <p className={s.stateTitle}>{config.phase === "UPCOMING" ? "이벤트 시작 전입니다" : config.phase === "ENDED" ? "이벤트가 종료되었습니다" : "지금은 참여를 받고 있지 않습니다"}</p>
              <p>{config.phase === "UPCOMING" && config.startDate ? `${kDate(config.startDate)}부터 참여하실 수 있습니다.` : "이미 참여하신 분은 아래 '내 접수 확인'에서 진행 상황을 확인하실 수 있습니다."}</p>
            </div>
          )}
          {config && open && <ReviewForm config={config} onDone={finish} />}
        </section>

        {/* ===== 내 접수 확인 ===== */}
        <section className={s.section} id="lookup" aria-labelledby="lookup-title">
          <p className={s.eyebrow}>MY ENTRY</p>
          <h2 id="lookup-title" className={s.titleKoBig}>내 접수 확인</h2>
          <p className={s.titleKo}>휴대폰 번호와 회원번호로 차수별 검토 상태, 사진 변화, 사은품 지급 현황을 확인하세요.</p>
          <Lookup config={config} />
        </section>

        <section className={s.notes} aria-labelledby="notes-title">
          <h2 id="notes-title">이벤트 유의사항</h2>
          <ul>{E.notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </section>
      </main>

      <footer className={s.footer}>
        <p className={s.footBrand}>UNI&amp;CORE</p>
        <p>{E.company.name} · 고객센터 {E.company.tel}</p>
        <p><a href={E.company.privacy} target="_blank" rel="noopener noreferrer">개인정보처리방침</a> · <a href={E.company.terms} target="_blank" rel="noopener noreferrer">이용약관</a> · <a href={product.urls.brand} target="_blank" rel="noopener noreferrer">유니앤코어 공식몰</a></p>
      </footer>

      {open && <div className={`${s.sticky} ${formInView ? "" : s.stickyShow}`}><button type="button" className={s.btnGold} onClick={() => toForm("sticky")} tabIndex={formInView ? -1 : 0}>{E.hero.cta}</button></div>}
    </div>
  );
}

/* ---------- 접수 완료 ---------- */
function Complete({ result, onLookup }: { result: SubmitResult; onLookup: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(result.applicationNumber); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* 길게 눌러 복사 */ } };
  return (
    <div className={s.page}>
      <header className={s.top}><a href={E.brandSite} className={s.brand}>UNI&amp;CORE</a></header>
      <main className={s.complete}>
        <div className={s.burst} aria-hidden="true">{Array.from({ length: 28 }, (_, i) => <i key={i} style={{ "--a": `${(360 / 28) * i}deg`, "--d": `${90 + (i % 5) * 34}px`, animationDelay: `${(i % 7) * 0.05}s` } as React.CSSProperties} />)}</div>
        <div className={s.seal} aria-hidden="true"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="29" /><path d="M19 33l9 9 17-19" /></svg></div>
        <h1 className={s.completeEn}>{E.complete.en1}<br />{E.complete.en2}</h1>
        <p className={s.completeKo}>{E.complete.ko1}<br /><b>{E.complete.ko2}</b></p>

        <dl className={s.receipt} aria-label="참여 완료 정보">
          <div><dt>신청자 이름</dt><dd>{result.name}</dd></div>
          {result.entryNo > 1 && <div><dt>참여 차수</dt><dd>{`${result.entryNo}차 참여`}</dd></div>}
          <div><dt>접수 번호</dt><dd className={s.receiptNo}>{result.applicationNumber}<button type="button" onClick={copy} aria-live="polite">{copied ? "복사됨" : "복사"}</button></dd></div>
          <div><dt>접수 날짜</dt><dd>{kDate(result.submittedAt)}</dd></div>
        </dl>
        <p className={s.keepNote}>휴대폰 번호와 회원번호로 언제든지 신청 내용과 지급 현황을 확인하실 수 있습니다. 며칠 더 사용하신 뒤 같은 번호로 <b>다음 차수</b>에 참여하시면 차수별 사진 변화를 한눈에 비교해 보실 수 있습니다.</p>

        <section className={s.completeRewards} aria-label="참여 보상 안내">
          <div><small>모든 정상 참여자</small><p><b>{result.rewards.participation.productName}</b>를 드립니다.</p></div>
          <div><small>우수 후기 {result.rewards.winnerCount}명</small><p><b>퍼스트 벌스데이 크림</b>을 추가로 드립니다.</p></div>
          <p className={s.completeNote}>당첨 결과는 개별 연락을 통해 안내됩니다. 사은품은 2027년 1월 신규 세미나 참석 시 지급됩니다.</p>
        </section>
        <div className={s.completeBtns}>
          <a className={s.btnGold} href={E.brandSite}>브랜드 스토리 보러 가기</a>
          <button type="button" className={s.btnGhost} onClick={onLookup}>내 접수 확인하기</button>
        </div>
      </main>
    </div>
  );
}

/* ---------- 내 접수 확인 (차수별 사진 변화) + 수정 요청 재제출 ---------- */
function Lookup({ config }: { config: EventConfig | null }) {
  const [phone, setPhone] = useState(""); const [member, setMember] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const [res, setRes] = useState<LookupResult | null>(null);
  const [editNo, setEditNo] = useState<number | null>(null);
  const [title, setTitle] = useState(""); const [content, setContent] = useState(""); const [rating, setRating] = useState(5);
  const [before, setBefore] = useState<PhotoState>(emptyPhoto); const [after, setAfter] = useState<PhotoState>(emptyPhoto);
  const [saved, setSaved] = useState("");
  const [zoom, setZoom] = useState<string | null>(null);

  const pickEdit = (e: LookupEntry | undefined) => {
    setEditNo(e ? e.entryNo : null);
    if (e) { setTitle(e.review.title); setContent(e.review.content); setRating(e.review.rating); }
  };
  const find = async (ev?: React.FormEvent) => {
    ev?.preventDefault(); setBusy(true); setError(""); setSaved("");
    try { const r = await lookupReview(phone, member); setRes(r); pickEdit([...r.entries].reverse().find((x) => x.canRevise)); }
    catch (x) { setRes(null); setError((x as ApiError).message); } finally { setBusy(false); }
  };
  const editing = res?.entries.find((x) => x.entryNo === editNo) || null;
  const resend = async () => {
    if (!editing) return;
    setBusy(true); setError("");
    try {
      const r = await reviseReview({ phone, memberNumber: member, entryNo: editing.entryNo, title, content, rating, ratingExperience: editing.review.ratingExperience ?? null,
        images: { ...(before.uploaded ? { before: { uploadId: before.uploaded.uploadId, token: before.uploaded.token } } : {}), ...(after.uploaded ? { after: { uploadId: after.uploaded.uploadId, token: after.uploaded.token } } : {}) } });
      setBefore(emptyPhoto); setAfter(emptyPhoto); await find(); setSaved(`${r.entryNo}차 후기를 다시 제출했습니다. 현재 상태: ${r.reviewStatusLabel}`);
    } catch (x) { setError((x as ApiError).message); } finally { setBusy(false); }
  };
  const n = [...content.trim()].length;
  const first = res?.entries[0], last = res?.entries[res.entries.length - 1];
  return (
    <div className={s.lookup}>
      <form onSubmit={find} className={s.lookupForm}>
        <label className={s.label} htmlFor="lk-phone">휴대폰 번호</label>
        <input id="lk-phone" className={s.input} value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d-]/g, "").slice(0, 13))} type="tel" inputMode="numeric" placeholder="010-0000-0000" autoComplete="tel-national" required />
        <label className={s.label} htmlFor="lk-member">유니앤코어 회원번호</label>
        <input id="lk-member" className={s.input} value={member} maxLength={30} onChange={(e) => setMember(e.target.value.replace(/[^A-Za-z0-9-]/g, ""))} placeholder="접수할 때 입력한 회원번호" autoComplete="off" autoCapitalize="characters" required />
        <p className={s.hint}>본인 사진을 보여 드리기 때문에 회원번호까지 맞아야 확인하실 수 있습니다.</p>
        <button className={s.btnGhost} disabled={busy}>{busy ? "확인 중…" : "접수 내용 확인"}</button>
      </form>
      {error && <p className={s.formError} role="alert">{error}</p>}
      {saved && <p className={s.okNote} role="status">{saved}</p>}
      {res && first && last && (
        <div className={s.lookupResult} aria-live="polite">
          <p className={s.lookupHead}><b data-notranslate>{res.name}</b>{` 님 · 총 ${res.entryCount}회 참여`}<small>{`최근 ${kDate(last.submittedAt)} 접수`}</small></p>

          {/* 1차 사용 전 → 최근 차수 사용 후 한눈에 */}
          {res.entries.length > 1 && (photoUrl(first.photos.before) || photoUrl(last.photos.after)) && (
            <div className={s.progressHero}>
              <figure>{photoUrl(first.photos.before) ? <button type="button" onClick={() => setZoom(photoUrl(first.photos.before))}><img src={photoUrl(first.photos.before)!} alt="1차 사용 전 사진" loading="lazy" /></button> : <span>사진 없음</span>}<figcaption>1차 · 사용 전</figcaption></figure>
              <i aria-hidden="true">→</i>
              <figure>{photoUrl(last.photos.after) ? <button type="button" onClick={() => setZoom(photoUrl(last.photos.after))}><img src={photoUrl(last.photos.after)!} alt={`${last.entryNo}차 사용 후 사진`} loading="lazy" /></button> : <span>사진 없음</span>}<figcaption>{`${last.entryNo}차 · 사용 후`}</figcaption></figure>
            </div>
          )}

          <ol className={s.timeline}>
            {res.entries.map((e) => (
              <li key={e.applicationNumber}>
                <div className={s.tlHead}>
                  <b>{`${e.entryNo}차 참여`}</b>
                  <span className={s.pill} data-st={e.reviewStatus}>{e.reviewStatusLabel}</span>
                  {e.isWinner && <span className={s.pill} data-st="WIN">우수 후기 🎉</span>}
                  <small>{kDay(e.submittedAt)}</small><small data-notranslate>{e.applicationNumber}</small>
                </div>
                <div className={s.tlPhotos}>
                  {(["before", "after"] as const).map((k) => {
                    const u = photoUrl(e.photos[k]);
                    return <figure key={k}>{u ? <button type="button" onClick={() => setZoom(u)}><img src={u} alt={`${e.entryNo}차 ${k === "before" ? "사용 전" : "사용 후"} 사진`} loading="lazy" /></button> : <span>미제출</span>}<figcaption>{k === "before" ? "사용 전" : "사용 후"}</figcaption></figure>;
                  })}
                </div>
                {e.statusReason && <p className={s.reason}><b>{e.reviewStatus === "REJECTED" ? "반려 사유" : "수정 요청 내용"}</b>{e.statusReason}</p>}
                {e.canRevise && editNo !== e.entryNo && <button type="button" className={s.btnGhost} onClick={() => pickEdit(e)}>{`${e.entryNo}차 후기 수정하기`}</button>}
              </li>
            ))}
          </ol>
          <p className={s.hint}>사진 링크는 보안을 위해 5분 동안만 열립니다. 사진이 보이지 않으면 &lsquo;접수 내용 확인&rsquo;을 다시 눌러 주세요.</p>

          <dl>
            {res.rewards.map((r) => <div key={r.type}><dt>{r.productName}</dt><dd><span className={s.pill} data-st={r.status}>{r.statusLabel}</span>{r.trackingNumber && <small>{r.carrier} {r.trackingNumber}</small>}</dd></div>)}
            {!res.rewards.length && <div><dt>사은품</dt><dd>후기 확인 후 지급 대상으로 등록됩니다</dd></div>}
            <div><dt>다음 참여</dt><dd>{res.nextEntry
              ? res.nextEntry.availableNow ? <a href="#write" className={s.pill} data-st="APPROVED">{`${res.nextEntry.entryNo}차 참여 가능`}</a> : `${res.nextEntry.entryNo}차 참여는 ${kDate(res.nextEntry.availableAt)}부터`
              : res.entryCount >= res.maxEntries ? `최대 ${res.maxEntries}회 모두 참여하셨습니다` : "지금은 참여를 받고 있지 않습니다"}</dd></div>
          </dl>
          <p className={s.hint}>사은품과 우수 후기 선정은 여러 번 참여하셔도 한 분당 1번입니다.</p>

          {editing && config && (
            <div className={s.revise}>
              <p className={s.label}>{`${editing.entryNo}차 후기를 수정해 다시 제출해 주세요`}</p>
              <input className={s.input} value={title} maxLength={config.titleMaxChars} onChange={(e) => setTitle(e.target.value)} aria-label="후기 제목" />
              <textarea className={s.textarea} rows={7} value={content} onChange={(e) => setContent(e.target.value)} aria-label="후기 내용" />
              <div className={s.counter}><b>{n.toLocaleString()}</b> / {config.maxChars.toLocaleString()}자 <i>(최소 {config.minChars}자)</i></div>
              <p className={s.hint}>사진을 바꾸려면 새 사진을 올려 주세요. 올리지 않으면 기존 사진이 유지됩니다.</p>
              <div className={s.photos}>
                <PhotoField kind="BEFORE" label="사용 전 사진" state={before} maxBytes={config.maxImageBytes} onChange={setBefore} onZoom={setZoom} />
                <PhotoField kind="AFTER" label="사용 후 사진" state={after} maxBytes={config.maxImageBytes} onChange={setAfter} onZoom={setZoom} />
              </div>
              <button type="button" className={s.btnGold} onClick={resend} disabled={busy || [before, after].some((p) => p.status === "uploading" || p.status === "processing")}>{`수정한 ${editing.entryNo}차 후기 다시 제출`}</button>
            </div>
          )}
        </div>
      )}
      {zoom && (
        <div className={s.zoom} role="dialog" aria-modal="true" aria-label="사진 크게 보기" onClick={() => setZoom(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoom} alt="크게 보기" /><button type="button" aria-label="닫기">×</button>
        </div>
      )}
    </div>
  );
}
