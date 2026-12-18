using System;
using EternalWorld.Data;
using EternalWorld.Net;
using EternalWorld.Vfx;
using UnityEngine;
using UnityEngine.UI;

namespace EternalWorld.UI
{
    /// <summary>
    /// 화면 UI: 시작 → 캐릭터 만들기 → 게임 HUD (활동 고르기 · 정산 · 이펙트 품질 · 정산 결과 창).
    /// 표시만 하고, 값은 모두 서버 응답을 그대로 쓴다.
    /// </summary>
    public class Hud : MonoBehaviour
    {
        public Action OnStart;
        public Action<string, string> OnCreate;
        public Action<Activity> OnPick;
        public Action OnClaim;
        public Action OnSummaryClosed;

        EwData data;
        RectTransform root, screen, toastBox;
        Text toastText;
        float toastUntil;
        Image flash;
        float flashA, flashDecay;

        // 게임 화면 요소
        Text nameText, levelText, goldText, walletText, pendingText, fxStatsText, actText;
        Image expFill;
        Button claimBtn, fxBtn;
        RectTransform zoneTabs, actList;
        string selectedZone;
        Character ch;
        float pendingBase, pendingAt;
        GameObject summary;

        public static Hud Create(EwData data)
        {
            var go = new GameObject("Hud", typeof(RectTransform));
            var canvas = go.AddComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = 10;
            var scaler = go.AddComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1280, 720);
            scaler.matchWidthOrHeight = 0.5f;
            go.AddComponent<GraphicRaycaster>();
            var h = go.AddComponent<Hud>();
            h.data = data;
            h.root = (RectTransform)go.transform;
            h.Build();
            return h;
        }

        void Build()
        {
            flash = Ui.Box(root, "ScreenFlash", new Color(1, 1, 1, 0), false);
            Ui.Fill(flash.rectTransform);
            screen = Ui.Fill(Ui.Rect(root, "Screen"));
            toastBox = Ui.Box(root, "Toast", new Color(0, 0, 0, 0.8f), false).rectTransform;
            Ui.Anchor(toastBox, new Vector2(0.5f, 1), new Vector2(0.5f, 1), new Vector2(0.5f, 1), new Vector2(0, -16), new Vector2(560, 44));
            toastText = Ui.Label(toastBox, "", 18, Color.white, TextAnchor.MiddleCenter);
            Ui.Fill(toastText.rectTransform, 12, 0, 12, 0);
            toastBox.gameObject.SetActive(false);
            EwVfx.FlashRequested += OnFlash;
            EwVfxSettings.Changed += OnFxChanged;
        }

        void OnDestroy()
        {
            EwVfx.FlashRequested -= OnFlash;
            EwVfxSettings.Changed -= OnFxChanged;
        }

        void OnFxChanged(FxQuality _) => RefreshFx();

        void OnFlash(Color c, float a)
        {
            flash.color = new Color(c.r, c.g, c.b, a);
            flashA = a;
            flashDecay = a / 0.25f;
        }

        void Update()
        {
            if (flashA > 0)
            {
                flashA = Mathf.Max(0, flashA - flashDecay * Time.unscaledDeltaTime);
                var c = flash.color; c.a = flashA; flash.color = c;
            }
            if (toastBox.gameObject.activeSelf && Time.unscaledTime > toastUntil) toastBox.gameObject.SetActive(false);
            if (ch != null && pendingText != null)
            {
                float sec = Mathf.Min(ch.capSec > 0 ? ch.capSec : float.MaxValue, pendingBase + (Time.unscaledTime - pendingAt));
                pendingText.text = ch.activity == null ? "활동을 골라 주세요" : $"쌓인 시간 {Ui.Duration(sec)}" + (ch.capSec > 0 ? $" / 최대 {Ui.Duration(ch.capSec)}" : "");
            }
            if (fxStatsText != null && EwVfx.Instance != null && Time.frameCount % 15 == 0) fxStatsText.text = EwVfx.Instance.GetStats().ToString();
        }

        public void Toast(string msg, bool error = false)
        {
            toastText.text = msg;
            toastText.color = error ? new Color(1f, 0.6f, 0.55f) : Color.white;
            toastBox.gameObject.SetActive(true);
            toastUntil = Time.unscaledTime + 3f;
        }

        RectTransform Card(float w, float h)
        {
            Ui.Clear(screen);
            ch = null; pendingText = null; fxStatsText = null;
            var bg = Ui.Box(screen, "Backdrop", new Color(0.03f, 0.04f, 0.07f, 0.55f));
            Ui.Fill(bg.rectTransform);
            var card = Ui.Box(screen, "Card", Ui.Panel);
            Ui.Anchor(card.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(w, h));
            Ui.Layout<VerticalLayoutGroup>(card.gameObject, 14, new RectOffset(32, 32, 28, 28));
            return card.rectTransform;
        }

        // ───────────────────────── 시작 화면 ─────────────────────────

        public void ShowTitle(string server, bool resume)
        {
            var c = Card(520, 380);
            Ui.Size(Ui.Label(c, "ETERNAL WORLD", 44, Ui.Accent, TextAnchor.MiddleCenter, FontStyle.Bold), h: 60);
            Ui.Size(Ui.Label(c, "비트파크 방치형 MMORPG · 3D 클라이언트", 18, Ui.Muted, TextAnchor.MiddleCenter), h: 28);
            Ui.Size(Ui.Label(c, $"서버 {server}", 14, Ui.Muted, TextAnchor.MiddleCenter), h: 22);
            if (!EwFont.HasKoreanFont) Ui.Size(Ui.Label(c, "※ 한글 글꼴(Noto Sans KR)이 아직 설치되지 않았습니다", 13, new Color(1f, 0.7f, 0.5f), TextAnchor.MiddleCenter), h: 20);
            Ui.Size(Ui.Btn(c, resume ? "이어서 하기" : "게스트로 시작", () => OnStart?.Invoke(), Ui.Accent * 0.8f, 24, "start"), h: 60);
            Ui.Size(Ui.Label(c, "성장 · 보상은 모두 서버가 계산합니다. 웹 버전과 같은 계정 · 같은 캐릭터입니다.", 14, Ui.Muted, TextAnchor.MiddleCenter), h: 40);
        }

        // ───────────────────────── 캐릭터 만들기 ─────────────────────────

        public void ShowCreate()
        {
            var c = Card(720, 470);
            Ui.Size(Ui.Label(c, "캐릭터 만들기", 30, Color.white, TextAnchor.MiddleCenter, FontStyle.Bold), h: 44);
            var input = Ui.Input(c, "이름 (2~12자)");
            Ui.Size(input, h: 52);
            var row = Ui.Rect(c, "Classes");
            Ui.Layout<HorizontalLayoutGroup>(row.gameObject, 10);
            Ui.Size(row, h: 210);
            string picked = data.classes[0].id;
            var buttons = new Button[data.classes.Length];
            for (int i = 0; i < data.classes.Length; i++)
            {
                var cls = data.classes[i];
                var col = EwData.Hex(cls.color, 0.75f);
                var b = Ui.Btn(row, "", null, col, 18, "class-" + cls.id);
                var t = b.GetComponentInChildren<Text>();
                t.text = $"<size=24><b>{cls.name}</b></size>\n\n{cls.desc}\n\n<size=14>공격 간격 {cls.interval:0.0}초</size>";
                t.supportRichText = true;
                t.fontStyle = FontStyle.Normal;
                Ui.Size(b, flexW: 1);
                buttons[i] = b;
                var id = cls.id;
                b.onClick.AddListener(() =>
                {
                    picked = id;
                    for (int k = 0; k < buttons.Length; k++)
                        buttons[k].GetComponent<Image>().color = EwData.Hex(data.classes[k].color, data.classes[k].id == id ? 1f : 0.45f);
                });
                b.GetComponent<Image>().color = EwData.Hex(cls.color, i == 0 ? 1f : 0.45f);
            }
            Ui.Size(Ui.Btn(c, "만들기", () => OnCreate?.Invoke(input.text.Trim(), picked), Ui.Accent * 0.8f, 22, "create"), h: 56);
        }

        // ───────────────────────── 게임 HUD ─────────────────────────

        public void ShowMain()
        {
            Ui.Clear(screen);
            summary = null;

            // 위쪽 정보 줄
            var top = Ui.Box(screen, "TopBar", Ui.Bg);
            Ui.Anchor(top.rectTransform, new Vector2(0, 1), new Vector2(1, 1), new Vector2(0.5f, 1), Vector2.zero, new Vector2(0, 64));
            Ui.Layout<HorizontalLayoutGroup>(top.gameObject, 18, new RectOffset(20, 20, 8, 8), TextAnchor.MiddleLeft);
            nameText = Ui.Label(top.transform, "", 22, Color.white, TextAnchor.MiddleLeft, FontStyle.Bold); Ui.Size(nameText, 240);
            levelText = Ui.Label(top.transform, "", 18, Ui.Accent); Ui.Size(levelText, 90);
            var expBg = Ui.Box(top.transform, "ExpBar", new Color(1, 1, 1, 0.1f)); Ui.Size(expBg, 300, 14);
            expFill = Ui.Box(expBg.transform, "Fill", new Color(0.45f, 0.75f, 1f), false);
            expFill.rectTransform.anchorMin = Vector2.zero; expFill.rectTransform.anchorMax = new Vector2(0, 1);
            expFill.rectTransform.offsetMin = expFill.rectTransform.offsetMax = Vector2.zero;
            goldText = Ui.Label(top.transform, "", 18, new Color(1f, 0.85f, 0.4f)); Ui.Size(goldText, 160);
            walletText = Ui.Label(top.transform, "", 16, Ui.Muted); Ui.Size(walletText, 200, flexW: 1);
            fxBtn = Ui.Btn(top.transform, "", () => EwVfxSettings.Toggle(), Ui.Button, 16, "fx-toggle"); Ui.Size(fxBtn, 150, 40);
            RefreshFx();

            // 왼쪽 활동 고르기
            var left = Ui.Box(screen, "Activities", Ui.Bg);
            Ui.Anchor(left.rectTransform, new Vector2(0, 0), new Vector2(0, 1), new Vector2(0, 0.5f), new Vector2(12, -16), new Vector2(330, -120));
            Ui.Layout<VerticalLayoutGroup>(left.gameObject, 8, new RectOffset(14, 14, 14, 14));
            Ui.Size(Ui.Label(left.transform, "활동", 20, Color.white, TextAnchor.MiddleLeft, FontStyle.Bold), h: 28);
            zoneTabs = Ui.Rect(left.transform, "Zones");
            var zg = zoneTabs.gameObject.AddComponent<GridLayoutGroup>();
            zg.cellSize = new Vector2(146, 40); zg.spacing = new Vector2(6, 6);
            Ui.Size(zoneTabs, h: 86);
            actList = Ui.Rect(left.transform, "List");
            Ui.Layout<VerticalLayoutGroup>(actList.gameObject, 6);
            Ui.Size(actList, h: 360);

            // 아래쪽 정산
            var bottom = Ui.Box(screen, "Bottom", Ui.Bg);
            Ui.Anchor(bottom.rectTransform, new Vector2(0.5f, 0), new Vector2(0.5f, 0), new Vector2(0.5f, 0), new Vector2(150, 14), new Vector2(620, 96));
            Ui.Layout<HorizontalLayoutGroup>(bottom.gameObject, 14, new RectOffset(18, 18, 12, 12), TextAnchor.MiddleLeft);
            var info = Ui.Rect(bottom.transform, "Info");
            Ui.Layout<VerticalLayoutGroup>(info.gameObject, 2);
            Ui.Size(info, flexW: 1);
            actText = Ui.Label(info, "", 18, Color.white, TextAnchor.MiddleLeft, FontStyle.Bold); Ui.Size(actText, h: 28);
            pendingText = Ui.Label(info, "", 16, Ui.Muted); Ui.Size(pendingText, h: 24);
            claimBtn = Ui.Btn(bottom.transform, "정산 받기", () => OnClaim?.Invoke(), Ui.Accent * 0.8f, 22, "claim");
            Ui.Size(claimBtn, 190, 64);

            // 이펙트 통계 (window.__ewVfx() 와 같은 값)
            fxStatsText = Ui.Label(screen, "", 12, new Color(1, 1, 1, 0.45f), TextAnchor.LowerRight);
            Ui.Anchor(fxStatsText.rectTransform, new Vector2(1, 0), new Vector2(1, 0), new Vector2(1, 0), new Vector2(-12, 8), new Vector2(760, 20));
        }

        void RefreshFx()
        {
            if (fxBtn != null) Ui.SetText(fxBtn, EwVfxSettings.Quality == FxQuality.High ? "이펙트: 높음" : "이펙트: 낮음");
        }

        public void SetCharacter(Character c, Wallet w)
        {
            ch = c;
            pendingBase = c.pendingSec;
            pendingAt = Time.unscaledTime;
            if (nameText == null) return;
            var cls = data.Class(c.classId);
            nameText.text = $"{c.name} <size=16><color=#{ColorUtility.ToHtmlStringRGB(EwData.Hex(cls.color))}>{cls.name}</color></size>";
            nameText.supportRichText = true;
            levelText.text = $"Lv {c.level}";
            float pct = c.expToNext > 0 ? Mathf.Clamp01((float)c.exp / c.expToNext) : 0;
            expFill.rectTransform.anchorMax = new Vector2(pct, 1);
            goldText.text = $"골드 {Ui.Num(c.gold)}";
            if (w != null) walletText.text = $"GP {Ui.Num(w.GP)} · SP {Ui.Num(w.SP)}";
            var a = c.activity;
            if (a == null) actText.text = "쉬는 중";
            else if (a.type == "hunt") actText.text = $"사냥 · {data.Zone(a.zoneId)?.name} · {data.Monster(a.monsterId)?.name}";
            else if (a.type == "gather") actText.text = $"채집 · {data.Node(a.nodeId)?.name}";
            else actText.text = a.type;
            if (selectedZone == null)
                selectedZone = a == null ? data.zones[0].id : a.type == "gather" ? data.ZoneOfNode(a.nodeId).id : a.zoneId ?? data.zones[0].id;
            BuildPicker();
        }

        void BuildPicker()
        {
            if (zoneTabs == null || ch == null) return;
            Ui.Clear(zoneTabs);
            foreach (var z in data.zones)
            {
                var zid = z.id;
                bool locked = ch.level < z.minLevel;
                var b = Ui.Btn(zoneTabs, locked ? $"{z.name} (Lv{z.minLevel})" : z.name, () => { selectedZone = zid; BuildPicker(); },
                    zid == selectedZone ? EwData.Hex(z.accent, 0.7f) : Ui.Button, 15, "zone-" + zid);
                b.interactable = !locked;
            }
            Ui.Clear(actList);
            var zone = data.Zone(selectedZone) ?? data.zones[0];
            var a = ch.activity;
            foreach (var mid in zone.monsters)
            {
                var m = data.Monster(mid);
                if (m == null) continue;
                bool cur = a != null && a.type == "hunt" && a.monsterId == mid;
                var b = Ui.Btn(actList, $"{(m.boss ? "★ " : "")}{m.name}  <size=13>Lv{m.level}</size>", () => OnPick?.Invoke(Activity.Hunt(zone.id, mid)),
                    cur ? EwData.Hex(m.color, 0.7f) : Ui.Button, 17, "hunt-" + mid);
                b.GetComponentInChildren<Text>().supportRichText = true;
                b.GetComponentInChildren<Text>().alignment = TextAnchor.MiddleLeft;
                Ui.Size(b, h: 40);
            }
            foreach (var nid in zone.nodes)
            {
                var n = data.Node(nid);
                if (n == null) continue;
                bool cur = a != null && a.type == "gather" && a.nodeId == nid;
                var b = Ui.Btn(actList, $"[채집] {n.name}  <size=13>{SkillName(n.skill)} {n.reqLevel}</size>", () => OnPick?.Invoke(Activity.Gather(nid)),
                    cur ? new Color(0.3f, 0.55f, 0.35f) : new Color(0.16f, 0.22f, 0.2f), 16, "gather-" + nid);
                b.GetComponentInChildren<Text>().supportRichText = true;
                b.GetComponentInChildren<Text>().alignment = TextAnchor.MiddleLeft;
                Ui.Size(b, h: 36);
            }
        }

        static string SkillName(string s) => s switch
        {
            "mining" => "채광", "woodcutting" => "벌목", "fishing" => "낚시", "herbalism" => "약초", _ => s,
        };

        public void SetClaimBusy(bool busy)
        {
            if (claimBtn != null) claimBtn.interactable = !busy;
        }

        // ───────────────────────── 정산 결과 ─────────────────────────

        public bool SummaryOpen => summary != null;

        public void ShowSummary(ClaimSummary s)
        {
            if (summary != null) Destroy(summary);
            var bg = Ui.Box(screen, "summary", new Color(0, 0, 0, 0.6f));
            Ui.Fill(bg.rectTransform);
            summary = bg.gameObject;
            var card = Ui.Box(bg.transform, "Card", Ui.Panel);
            Ui.Anchor(card.rectTransform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(460, 420));
            Ui.Layout<VerticalLayoutGroup>(card.gameObject, 10, new RectOffset(30, 30, 26, 26));
            Ui.Size(Ui.Label(card.transform, "정산 결과", 28, Ui.Accent, TextAnchor.MiddleCenter, FontStyle.Bold), h: 40);
            void Row(string k, string v)
            {
                var r = Ui.Rect(card.transform, k);
                Ui.Layout<HorizontalLayoutGroup>(r.gameObject, 8);
                Ui.Size(Ui.Label(r, k, 18, Ui.Muted), flexW: 1);
                Ui.Size(Ui.Label(r, v, 18, Color.white, TextAnchor.MiddleRight, FontStyle.Bold), 200);
                Ui.Size(r, h: 28);
            }
            Row("진행 시간", Ui.Duration(s.usedSec) + (s.cappedSec > 0 ? $" (최대치 초과 {Ui.Duration(s.cappedSec)})" : ""));
            if (s.kills > 0 || s.deaths > 0) Row("처치 / 쓰러짐", $"{s.kills} / {s.deaths}");
            if (s.gathers > 0) Row("채집", $"{s.gathers}회 (+{s.skillXp} 숙련)");
            Row("경험치", "+" + Ui.Num(s.exp));
            Row("골드", "+" + Ui.Num(s.gold));
            if (s.levelsGained > 0) Row("레벨 업", $"+{s.levelsGained} → Lv {s.level}");
            Ui.Size(Ui.Label(card.transform, "아이템 · 장비 · 업적은 웹 버전 가방에서 확인할 수 있습니다", 13, Ui.Muted, TextAnchor.MiddleCenter), h: 36);
            Ui.Size(Ui.Btn(card.transform, "확인", CloseSummary, Ui.Accent * 0.8f, 20, "summary-close"), h: 50);
        }

        public void CloseSummary()
        {
            if (summary != null) Destroy(summary);
            summary = null;
            OnSummaryClosed?.Invoke();
        }

        public static string ErrorText(string code) => code switch
        {
            "unauthorized" => "다시 로그인해 주세요",
            "network" => "서버에 연결할 수 없습니다",
            "rate_limited" => "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요",
            "bad_name" => "이름은 2~12자로 입력해 주세요",
            "name_taken" => "이미 쓰고 있는 이름입니다",
            "character_limit" => "캐릭터는 계정당 3명까지 만들 수 있습니다",
            "zone_locked" => "아직 갈 수 없는 지역입니다",
            "level_too_low" => "레벨이 부족합니다",
            "skill_too_low" => "생활 스킬 레벨이 부족합니다",
            "bad_credentials" => "저장된 게스트 정보가 맞지 않습니다",
            "account_suspended" => "이용이 제한된 계정입니다",
            _ => code,
        };
    }
}
