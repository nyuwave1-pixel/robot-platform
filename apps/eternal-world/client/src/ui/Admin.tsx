/** 운영 관리자 화면 (#admin). 서버가 역할별 권한을 다시 확인한다 — 화면은 편의일 뿐이다. */
import { useEffect, useState } from "react";
import { api, errText } from "../api";
import { fmt } from "./common";

const KEY = "ew-admin-key";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

export default function Admin() {
  const [key, setKey] = useState(() => sessionStorage.getItem(KEY) ?? "");
  const [role, setRole] = useState<string | null>(null);
  const [tab, setTab] = useState("dashboard");
  const [msg, setMsg] = useState("");
  const call = async (method: string, path: string, body?: unknown) => {
    try { setMsg(""); return await api(method, `/admin${path}`, body, { "x-admin-key": key }); } catch (e) { setMsg(errText(e)); return null; }
  };
  const login = async () => { const r = await call("GET", "/whoami"); if (r) { sessionStorage.setItem(KEY, key); setRole(r.role); } };
  useEffect(() => { if (key) login(); }, []);

  if (!role) return (
    <div className="h-full grid place-items-center p-4">
      <div className="panel p-5 w-full max-w-sm">
        <div className="panel-title mb-3">ETERNAL WORLD 운영</div>
        <input type="password" className="w-full rounded-lg bg-ink-800 border border-white/10 px-3 py-2" placeholder="관리자 키" value={key} onChange={(e) => setKey(e.target.value)} />
        <button className="btn btn-gold w-full mt-3" onClick={login}>들어가기</button>
        {msg && <p className="text-red-300 text-sm mt-2">{msg}</p>}
      </div>
    </div>
  );

  const tabs = [["dashboard", "대시보드"], ["sales", "세일즈"], ["accounts", "회원 · 포인트"], ["config", "운영 설정"], ["audit", "감사 로그"]];
  return (
    <div className="h-full flex flex-col">
      <header className="flex items-center gap-2 px-4 py-2 border-b border-white/10 bg-ink-900">
        <b className="panel-title mr-4">ETERNAL WORLD 운영</b>
        {tabs.map(([id, l]) => <button key={id} className={`btn ${tab === id ? "btn-gold" : "btn-dark"} text-xs`} onClick={() => setTab(id)}>{l}</button>)}
        <span className="ml-auto text-xs text-white/50">역할: {role}</span>
        <button className="btn btn-dark text-xs" onClick={() => { sessionStorage.removeItem(KEY); setRole(null); setKey(""); }}>나가기</button>
      </header>
      {msg && <div className="bg-red-900/50 text-red-200 text-sm px-4 py-2">{msg}</div>}
      <div className="flex-1 overflow-y-auto scroll-thin p-4">
        {tab === "dashboard" && <Dashboard call={call} />}
        {tab === "sales" && <Sales call={call} />}
        {tab === "accounts" && <Accounts call={call} />}
        {tab === "config" && <Config call={call} />}
        {tab === "audit" && <Audit call={call} />}
      </div>
    </div>
  );
}

type Call = (m: string, p: string, b?: unknown) => Promise<Any>;

function Dashboard({ call }: { call: Call }) {
  const [d, setD] = useState<Any>(null);
  useEffect(() => { call("GET", "/dashboard").then(setD); }, []);
  if (!d) return null;
  const cards = [["전체 계정", d.accounts], ["캐릭터", d.characters], ["DAU (24시간)", d.dau], ["MAU (30일)", d.mau], ["방치 활동 중", d.activeNow], ["정산 (24시간)", d.settlements24h], ["골드 생성 (24시간)", d.gold.created], ["골드 소각 (24시간)", d.gold.burned]];
  return (
    <div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {cards.map(([k, v]) => <div key={k} className="panel p-3"><div className="text-xs text-white/50">{k}</div><div className="text-2xl font-extrabold">{fmt(Number(v))}</div></div>)}
      </div>
      <div className="grid md:grid-cols-3 gap-3 mt-4">
        <div className="panel p-3"><div className="font-bold mb-2">포인트 (24시간)</div>{d.points.map((p: Any) => <div key={p.currency + p.test_mode} className="text-sm flex justify-between"><span>{p.currency}{p.test_mode && " (테스트)"}</span><span>발행 {fmt(p.issued)} · 사용/회수 {fmt(p.spent)}</span></div>)}{!d.points.length && <div className="text-sm text-white/40">없음</div>}</div>
        <div className="panel p-3"><div className="font-bold mb-2">세일즈 주문</div>{d.sales.map((s: Any) => <div key={s.status + s.test_mode} className="text-sm flex justify-between"><span>{s.status}{s.test_mode && " (테스트)"}</span><span>{s.n}건 · {fmt(s.amount)}원</span></div>)}{!d.sales.length && <div className="text-sm text-white/40">없음</div>}</div>
        <div className="panel p-3"><div className="font-bold mb-2">레벨 분포</div>{d.levels.map((l: Any) => <div key={l.band} className="text-sm flex justify-between"><span>Lv.{l.band}~{l.band + 9}</span><span>{l.n}</span></div>)}</div>
      </div>
      <BossCard call={call} />
      <p className="text-xs text-white/40 mt-4">게임 매출 · 결제 지표는 비트파크 주문 서버 연동 후 표시됩니다 (지금은 세일즈 웹훅 / 테스트 주문만 집계).</p>
    </div>
  );
}

function BossCard({ call }: { call: Call }) {
  const [b, setB] = useState<Any>(null);
  const load = () => call("GET", "/boss").then((r) => r && setB(r));
  useEffect(() => { load(); }, []);
  if (!b) return null;
  return (
    <div className="panel p-3 mt-4" data-testid="admin-boss">
      <div className="flex items-center justify-between">
        <div className="font-bold">월드 보스</div>
        <button className="btn btn-dark text-xs" onClick={async () => { if (confirm("지금 보스를 소환할까요? (살아 있는 보스가 있으면 아무 일도 없습니다)")) { await call("POST", "/boss/spawn"); load(); } }}>지금 소환</button>
      </div>
      {b.boss ? (
        <div className="text-sm mt-1">{b.boss.name} · 체력 {fmt(b.boss.hp)} / {fmt(b.boss.maxHp)} ({((b.boss.hp / b.boss.maxHp) * 100).toFixed(1)}%) · 참여 {b.participants}명</div>
      ) : (
        <div className="text-sm mt-1 text-white/60">{b.enabled ? `대기 중${b.respawnAt ? ` — ${new Date(b.respawnAt).toLocaleString("ko-KR")} 등장` : ""}` : "꺼져 있음 (운영 설정)"}</div>
      )}
      {b.lastKill && <div className="text-xs text-white/40 mt-1">지난 처치: {b.lastKill.name} · {b.lastKill.killer ?? "-"} · {new Date(b.lastKill.killedAt).toLocaleString("ko-KR")}</div>}
    </div>
  );
}

function Sales({ call }: { call: Call }) {
  const [d, setD] = useState<Any>(null);
  const [acc, setAcc] = useState("");
  const [amount, setAmount] = useState(50000);
  const load = () => call("GET", "/sales").then((r) => r && setD(r));
  useEffect(() => { load(); }, []);
  if (!d) return null;
  return (
    <div>
      <div className="flex flex-wrap gap-2 items-end mb-4">
        {d.testMode ? (
          <div className="panel p-3 flex flex-wrap gap-2 items-end">
            <div><div className="text-xs text-white/50">구매자 계정 ID</div><input className="rounded bg-ink-800 border border-white/10 px-2 py-1 w-80 text-xs font-mono" value={acc} onChange={(e) => setAcc(e.target.value)} /></div>
            <div><div className="text-xs text-white/50">금액(원)</div><input type="number" className="rounded bg-ink-800 border border-white/10 px-2 py-1 w-28" value={amount} onChange={(e) => setAmount(Number(e.target.value))} /></div>
            <button className="btn btn-blue text-xs" onClick={async () => { if (await call("POST", "/sales/test-order", { accountId: acc, amountKrw: amount })) load(); }}>테스트 주문 만들기</button>
          </div>
        ) : <div className="text-xs text-white/50">테스트 모드 꺼짐 — 실제 주문은 비트파크 웹훅으로만 들어옵니다.</div>}
        <button className="btn btn-dark text-xs" onClick={async () => { const r = await call("POST", "/sales/confirm-due"); if (r) { alert(`${r.confirmed}건 확정`); load(); } }}>환불 기간 지난 주문 확정</button>
      </div>
      <table className="w-full text-sm">
        <thead className="text-white/50 text-xs"><tr><th className="text-left">주문</th><th>구매자</th><th>추천인</th><th>금액</th><th>SP(구매/추천)</th><th>상태</th><th>확정 예정</th><th /></tr></thead>
        <tbody>
          {d.events.map((e: Any) => (
            <tr key={e.id} className="border-t border-white/5">
              <td className="py-1">{e.order_id} {e.test_mode && <span className="tag bg-purple-600/40">테스트</span>}</td>
              <td className="text-center">{e.buyer_name ?? "-"}</td><td className="text-center">{e.referrer_name ?? "-"}</td>
              <td className="text-center">{fmt(e.amount_krw)}</td><td className="text-center">{e.buyer_sp}/{e.referrer_sp}</td>
              <td className="text-center">{e.status}{e.reject_reason && ` (${e.reject_reason})`}</td>
              <td className="text-center text-xs">{new Date(e.hold_until).toLocaleDateString("ko-KR")}</td>
              <td className="text-right space-x-1">
                {e.status === "pending" && <button className="btn btn-gold text-[11px] px-2 py-0.5" onClick={async () => { if (confirm("환불 기간 전 즉시 확정합니다. 계속할까요?") && await call("POST", `/sales/${e.id}/confirm`, { force: true })) load(); }}>즉시 확정</button>}
                {(e.status === "pending" || e.status === "confirmed") && <button className="btn btn-dark text-[11px] px-2 py-0.5" onClick={async () => { if (confirm("환불 처리합니다 (확정된 SP 는 회수)") && await call("POST", `/sales/${e.id}/refund`)) load(); }}>환불</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Accounts({ call }: { call: Call }) {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Any[]>([]);
  const search = () => call("GET", `/accounts?q=${encodeURIComponent(q)}`).then((r) => r && setRows(r.accounts));
  useEffect(() => { search(); }, []);
  const adjust = async (id: string) => {
    const cur = prompt("통화 (GP 또는 SP)", "GP"); if (!cur) return;
    const amt = Number(prompt("금액 (차감은 음수)", "10")); if (!amt) return;
    const reason = prompt("사유 (감사 로그에 남습니다)"); if (!reason) return;
    if (await call("POST", "/points/adjust", { accountId: id, currency: cur.toUpperCase(), amount: amt, reason, requestId: crypto.randomUUID() })) search();
  };
  return (
    <div>
      <form className="flex gap-2 mb-3" onSubmit={(e) => { e.preventDefault(); search(); }}>
        <input className="rounded bg-ink-800 border border-white/10 px-3 py-1.5 w-80" placeholder="이름 · 캐릭터 · 게스트 코드 · 추천 코드 · 계정 ID" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn btn-gold text-xs">검색</button>
      </form>
      {rows.map((a) => (
        <div key={a.id} className="panel p-3 mb-2 text-sm">
          <div className="flex flex-wrap items-center gap-3">
            <b>{a.display_name}</b><span className="text-white/40 text-xs font-mono">{a.id}</span>
            <span className="tag bg-white/10">{a.kind}</span>
            <span className={`tag ${a.status === "active" ? "bg-green-700/50" : "bg-red-700/60"}`}>{a.status}</span>
            <span className="text-xs">GP {fmt(a.wallet.GP ?? 0)} · SP {fmt(a.wallet.SP ?? 0)}</span>
            <span className="ml-auto space-x-1">
              <button className="btn btn-dark text-[11px] px-2 py-0.5" onClick={() => navigator.clipboard?.writeText(a.id)}>ID 복사</button>
              <button className="btn btn-dark text-[11px] px-2 py-0.5" onClick={() => adjust(a.id)}>포인트 조정</button>
              <button className="btn btn-dark text-[11px] px-2 py-0.5" onClick={async () => { const reason = prompt("사유"); if (reason !== null && await call("POST", `/accounts/${a.id}/status`, { status: a.status === "active" ? "suspended" : "active", reason })) search(); }}>{a.status === "active" ? "이용 정지" : "정지 해제"}</button>
            </span>
          </div>
          <div className="text-xs text-white/55 mt-1">{a.characters.map((c: Any) => `${c.name} (Lv.${c.level}, ${fmt(c.gold)}G)`).join(" · ") || "캐릭터 없음"}</div>
        </div>
      ))}
    </div>
  );
}

function Config({ call }: { call: Call }) {
  const [rows, setRows] = useState<Any[]>([]);
  const load = () => call("GET", "/config").then((r) => r && setRows(r.settings));
  useEffect(() => { load(); }, []);
  return (
    <div className="space-y-2 max-w-2xl">
      {rows.map((s) => (
        <div key={s.key} className="panel p-3 flex items-center gap-3">
          <div className="flex-1"><div className="font-bold text-sm">{s.label}</div><div className="text-xs text-white/40">{s.key} · 기본값 {String(s.def)}</div></div>
          <b>{String(s.value)}</b>
          <button className="btn btn-dark text-xs" disabled={!s.editable} onClick={async () => {
            const v = prompt(`${s.label} 새 값`, String(s.value)); if (v === null) return;
            const value = typeof s.def === "boolean" ? v === "true" : Number(v);
            if (await call("PUT", `/config/${s.key}`, { value })) load();
          }}>변경</button>
        </div>
      ))}
    </div>
  );
}

function Audit({ call }: { call: Call }) {
  const [rows, setRows] = useState<Any[]>([]);
  useEffect(() => { call("GET", "/audit").then((r) => r && setRows(r.logs)); }, []);
  return (
    <table className="w-full text-xs">
      <tbody>
        {rows.map((l) => (
          <tr key={l.id} className="border-t border-white/5">
            <td className="py-1 text-white/50">{new Date(l.created_at).toLocaleString("ko-KR")}</td><td>{l.actor}</td><td className="font-bold">{l.action}</td><td>{l.target}</td><td className="font-mono text-white/60">{JSON.stringify(l.detail)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
