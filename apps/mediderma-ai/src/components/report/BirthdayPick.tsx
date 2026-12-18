"use client";
/**
 * 결과 화면의 퍼스트 벌스데이 크림 별도 추천 — 모든 결과에 함께 보여 주되,
 * 내 결과와 맞닿는 근거(주름·탄력·목 관찰, 설문, 목표)가 있으면 그 근거를 같이 표시한다.
 */
import Icon from "@/components/ui/Icon";
import { fmt, useI18n } from "@/lib/i18n";
import { useApp } from "@/lib/client/store";
import { track } from "@/lib/client/telemetry";
import { PRODUCTS } from "@/lib/care/knowledge";
import type { CarePlan } from "@/lib/care/recommend";

const BIRTHDAY_SITE = "https://birthday.unincore.com/";

export default function BirthdayPick({ plan }: { plan: CarePlan | null }) {
  const { t } = useI18n();
  const { config } = useApp();
  if (config.products.birthdayCream?.enabled === false) return null;
  const b = t.report.birthdayPick;
  const kb = t.kb.products.birthdayCream;
  const reasons = (plan?.productReasons.birthdayCream ?? []).flatMap((r) =>
    r.type === "observation" ? [fmt(t.care.reasonObservation, { zone: t.zones[r.zone], metric: t.metrics[r.metric].name, value: r.value })]
      : r.type === "survey" ? [fmt(t.care.reasonSurvey, { item: t.care.surveyItems[r.key as keyof typeof t.care.surveyItems] ?? r.key })]
      : r.type === "goal" ? [fmt(t.care.reasonGoal, { item: t.survey.goals[r.key as keyof typeof t.survey.goals] ?? r.key })]
      : [],
  );
  return (
    <section className="relative overflow-hidden rounded-2xl border border-amber-300/50 bg-gradient-to-br from-amber-300/15 via-panel to-panel p-5 sm:p-7" data-testid="birthday-pick">
      <div className="grid items-center gap-5 sm:grid-cols-[180px_1fr]">
        <img src="/products/birthdayCream.webp" alt={kb.name} width={180} height={180} loading="lazy" className="mx-auto h-40 w-40 object-contain sm:h-44 sm:w-44" />
        <div>
          <p className="inline-flex items-center gap-1 rounded-full bg-amber-300/25 px-2.5 py-0.5 font-brand text-[11px] font-extrabold tracking-[0.2em] text-amber-200"><Icon name="sparkle" size={14} />{b.badge}</p>
          <h2 className="mt-2 font-display text-2xl font-normal">{b.title}</h2>
          <p className="mt-1 text-lg font-semibold">{kb.name} <span className="text-sm font-normal text-silver">· {kb.tagline}</span></p>
          <p className="mt-2 text-sm text-silver">{b.sub}</p>
          <ul className="mt-3 flex flex-wrap gap-1.5">
            {kb.points.map((pt) => <li key={pt} className="rounded-full border border-amber-300/40 px-2.5 py-1 text-xs">{pt}</li>)}
          </ul>
          <p className="mt-3 text-xs font-semibold">{b.why}</p>
          <ul className="mt-1 space-y-0.5 text-xs text-silver">
            {(reasons.length ? reasons : [b.default]).map((r) => <li key={r} className="flex gap-1.5"><Icon name="check" size={14} className="mt-0.5 text-amber-300" />{r}</li>)}
          </ul>
          <p className="mt-2 text-xs text-silver-soft">{kb.how}</p>
          <div className="mt-4 flex flex-wrap gap-2" data-no-export>
            <a href={BIRTHDAY_SITE} target="_blank" rel="noopener noreferrer" onClick={() => track("product_click", { product: "birthdayCream" })} data-testid="birthday-more" className="inline-flex items-center gap-1 rounded-full bg-amber-300 px-5 py-2.5 text-sm font-semibold text-black hover:bg-amber-200">{b.more} <Icon name="external" size={16} /></a>
            <a href={PRODUCTS.birthdayCream.url} target="_blank" rel="noopener noreferrer" onClick={() => track("product_click", { product: "birthdayCream" })} className="rounded-full border border-silver/40 px-5 py-2.5 text-sm hover:border-amber-300">{b.shop}</a>
          </div>
        </div>
      </div>
    </section>
  );
}
