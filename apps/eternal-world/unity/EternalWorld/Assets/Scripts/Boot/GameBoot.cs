using System;
using System.Collections;
using System.Threading.Tasks;
using EternalWorld.Data;
using EternalWorld.Net;
using EternalWorld.UI;
using EternalWorld.Vfx;
using EternalWorld.World;
using UnityEngine;
using UnityEngine.EventSystems;

namespace EternalWorld.Boot
{
    /// <summary>
    /// 시작점. 씬에 아무것도 없어도 실행되면 스스로 화면 · 월드 · 이펙트 관리자를 만든다.
    /// 흐름: 세션 확인 → (게스트 시작) → 캐릭터 만들기 → 게임. 15초마다 캐릭터를 새로 받아 쌓인 시간을 맞춘다.
    /// </summary>
    public class GameBoot : MonoBehaviour
    {
        const float RefreshSec = 15f;

        EwData data;
        EwApi api;
        Hud hud;
        WorldView world;
        Wallet wallet;
        Character ch;
        float nextRefresh;
        bool busy;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void AutoStart()
        {
            if (FindAnyObjectByType<GameBoot>() != null) return;
            new GameObject("GameBoot").AddComponent<GameBoot>();
        }

        void Start()
        {
            Application.targetFrameRate = 60;
            data = EwData.Load();
            api = new EwApi();
            EnsureEventSystem();
            EwVfx.Ensure();
            world = WorldView.Create(data);
            hud = Hud.Create(data);
            hud.OnStart = () => Run(StartGuest);
            hud.OnCreate = (name, cls) => Run(() => CreateCharacter(name, cls));
            hud.OnPick = a => Run(() => Pick(a));
            hud.OnClaim = () => Run(Claim);
            hud.OnSummaryClosed = () => world.Paused = false;

            var shot = Arg("-ewShot");
            if (shot != null) StartCoroutine(Shots(shot, float.TryParse(Arg("-ewShotDelay"), out var d) ? d : 6f));
            if (HasArg("-ewDemo")) StartDemo(Arg("-ewClass") ?? "warrior");
            else Run(Resume);
        }

        // ───────── 명령줄 (PC 에서 화면 확인용) ─────────
        static bool HasArg(string name) => Array.IndexOf(Environment.GetCommandLineArgs(), name) >= 0;
        static string Arg(string name)
        {
            var a = Environment.GetCommandLineArgs();
            int i = Array.IndexOf(a, name);
            return i >= 0 && i + 1 < a.Length ? a[i + 1] : null;
        }

        /// <summary>
        /// 데모: 서버 없이 화면 · 이펙트 · 모델만 확인한다. 보상 · 저장 없음 (서버 규칙과 무관한 연출 확인용).
        /// 실행 예: EternalWorld.exe -ewDemo -ewClass mage -ewShot C:\shots\mage -ewShotDelay 8
        /// </summary>
        void StartDemo(string classId)
        {
            var z = data.zones[0];
            ch = new Character
            {
                id = "demo", name = "데모", classId = classId, level = 12, exp = 40, expToNext = 100, gold = 0,
                derived = new Derived { atk = 40, def = 10, maxHp = 300, crit = 0.25f, interval = data.Class(classId).interval,
                    skills = new SkillsInfo { strike = new StrikeInfo { id = data.StrikeOf(classId)?.id ?? "demo", mult = 2f, cd = 3f } } },
                activity = Activity.Hunt(z.id, z.monsters[Math.Min(1, z.monsters.Length - 1)]),
            };
            hud.ShowMain();
            hud.OnPick = a => { ch.activity = a; world.SetCharacter(ch); hud.SetCharacter(ch, null); };
            hud.OnClaim = () => hud.Toast("데모 모드 — 서버에 연결되지 않아 정산이 없습니다");
            world.SetCharacter(ch);
            hud.SetCharacter(ch, null);
            hud.Toast("데모 모드 — 서버 없이 화면 · 이펙트만 확인합니다");
            demo = true;
        }

        bool demo;

        IEnumerator Shots(string prefix, float delay)
        {
            yield return new WaitForSeconds(delay);
            for (int i = 1; i <= 3; i++)
            {
                var path = $"{prefix}_{i}.png";
                ScreenCapture.CaptureScreenshot(path);
                Debug.Log($"[EW] shot {path} | {world.Describe()} | {EwVfx.Instance.GetStats()}");
                yield return new WaitForSeconds(1.3f);
            }
            if (demo && ch != null && WantLevelShot)
            {
                ch.level += 1;
                world.SetCharacter(ch);
                yield return new WaitForSeconds(0.5f);
                ScreenCapture.CaptureScreenshot($"{prefix}_levelup.png");
                Debug.Log($"[EW] shot {prefix}_levelup.png | {EwVfx.Instance.GetStats()}");
                yield return new WaitForSeconds(0.5f);
            }
            Debug.Log("[EW] shots done");
            Application.Quit();
        }

        bool WantLevelShot => HasArg("-ewLevelUp");

        static void EnsureEventSystem()
        {
            if (FindAnyObjectByType<EventSystem>() != null) return;
            var es = new GameObject("EventSystem");
            es.AddComponent<EventSystem>();
            es.AddComponent<StandaloneInputModule>();
        }

        void Update()
        {
            if (ch != null && !demo && !busy && Time.unscaledTime >= nextRefresh) Run(Refresh);
#if UNITY_EDITOR || DEVELOPMENT_BUILD
            if (Input.GetKeyDown(KeyCode.F9) && world != null) Debug.Log("[EW] " + world.Describe() + " | " + EwVfx.Instance.GetStats());
#endif
        }

        /// <summary>비동기 작업을 하나씩 실행하고, 실패하면 알림으로 보여 준다.</summary>
        async void Run(Func<Task> job)
        {
            if (busy) return;
            busy = true;
            hud.SetClaimBusy(true);
            try { await job(); }
            catch (ApiException e)
            {
                hud.Toast(Hud.ErrorText(e.Code), true);
                Debug.LogWarning($"[EW] api {e.Status} {e.Code}");
                if (e.Code == "unauthorized") { ch = null; hud.ShowTitle(api.BaseUrl, api.HasGuest); }
            }
            catch (Exception e)
            {
                hud.Toast("오류: " + e.Message, true);
                Debug.LogException(e);
            }
            finally
            {
                busy = false;
                if (hud != null) hud.SetClaimBusy(false);
                nextRefresh = Time.unscaledTime + RefreshSec;
            }
        }

        async Task Resume()
        {
            if (!api.HasSession)
            {
                hud.ShowTitle(api.BaseUrl, api.HasGuest);
                return;
            }
            try { await LoadAccount(); }
            catch (ApiException e) when (e.Code == "unauthorized" && api.HasGuest)
            {
                await api.ResumeGuest();
                await LoadAccount();
            }
        }

        async Task StartGuest()
        {
            if (api.HasGuest)
            {
                try { await api.ResumeGuest(); await LoadAccount(); return; }
                catch (ApiException e) when (e.Code == "bad_credentials") { /* 저장된 게스트가 없어졌으면 새로 만든다 */ }
            }
            await api.StartGuest();
            hud.Toast($"게스트 계정을 만들었습니다 ({api.GuestCode})");
            await LoadAccount();
        }

        async Task LoadAccount()
        {
            var me = await api.Me();
            wallet = me.wallet;
            if (me.characters == null || me.characters.Length == 0)
            {
                hud.ShowCreate();
                return;
            }
            var r = await api.GetCharacter(me.characters[0].id);
            hud.ShowMain();
            Apply(r);
        }

        async Task CreateCharacter(string name, string classId)
        {
            var id = await api.CreateCharacter(name, classId);
            var r = await api.GetCharacter(id);
            // 처음엔 첫 지역 첫 몬스터를 사냥하게 둔다
            if (r.character.activity == null)
            {
                var z = data.zones[0];
                r = await api.SetActivity(id, Activity.Hunt(z.id, z.monsters[0]));
            }
            hud.ShowMain();
            Apply(r);
        }

        async Task Pick(Activity a)
        {
            if (ch == null) return;
            // 활동을 바꾸면 서버가 그때까지 쌓인 시간을 먼저 정산한다
            var r = await api.SetActivity(ch.id, a);
            Apply(r);
        }

        async Task Claim()
        {
            if (ch == null) return;
            var r = await api.Claim(ch.id);
            Apply(r);
            if (!r.hasSummary) hud.Toast("아직 정산할 시간이 충분히 쌓이지 않았습니다");
        }

        async Task Refresh()
        {
            if (ch == null) return;
            var r = await api.GetCharacter(ch.id);
            Apply(r);
        }

        void Apply(CharacterResponse r)
        {
            if (r?.character == null) return;
            ch = r.character;
            if (r.hasSummary && r.summary != null)
            {
                world.Paused = true; // 결과 창을 닫으면 레벨업 연출
                hud.ShowSummary(r.summary);
            }
            world.SetCharacter(ch);
            hud.SetCharacter(ch, wallet);
        }
    }
}
