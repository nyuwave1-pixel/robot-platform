using System.Collections;
using System.Collections.Generic;
using EternalWorld.Data;
using EternalWorld.Net;
using EternalWorld.UI;
using EternalWorld.Vfx;
using UnityEngine;

namespace EternalWorld.World
{
    /// <summary>
    /// 3D 전투 화면. 서버가 정한 활동(사냥 · 채집)을 보여 주기만 한다.
    /// 화면의 피해 숫자 · 처치는 연출이며, 실제 보상은 서버 정산(claim)에서만 결정된다 (웹 버전과 같은 원칙).
    /// </summary>
    public class WorldView : MonoBehaviour
    {
        public static WorldView Instance { get; private set; }

        /// <summary>요약 창이 열려 있으면 레벨업 연출을 미룬다 (웹 버전 sync.paused 와 같음)</summary>
        public bool Paused;

        EwData data;
        EwVfx vfx;
        Camera cam;
        Transform camRig;
        Light sun;

        GameObject groundRoot;
        GameObject hero;
        GameObject foe;
        GameObject node;
        string heroClass;
        string zoneId;
        string activityKey;
        Color classColor = Color.white;

        float foeHp, foeMaxHp;
        float nextSwing, nextStrike;
        bool busy;
        int lastLevel = -1;
        bool pendingLevelUp;

        Character ch;

        // 화면 흔들림
        float shakeAmp, shakeUntil, shakeDur;
        Vector3 camBase;

        readonly List<FloatText> floats = new List<FloatText>();

        class FloatText { public TextMesh tm; public float born, life; public Vector3 vel; }

        static readonly Vector3 HeroPos = new Vector3(-1.4f, 0, 0);
        static readonly Vector3 FoePos = new Vector3(1.4f, 0, 0);

        public static WorldView Create(EwData data)
        {
            var go = new GameObject("World");
            var w = go.AddComponent<WorldView>();
            w.data = data;
            return w;
        }

        void Awake()
        {
            Instance = this;
            vfx = EwVfx.Ensure();
            BuildCameraAndLight();
            EwVfx.ShakeRequested += OnShake;
        }

        void OnDestroy()
        {
            EwVfx.ShakeRequested -= OnShake;
            if (Instance == this) Instance = null;
        }

        void BuildCameraAndLight()
        {
            camRig = new GameObject("CameraRig").transform;
            camRig.SetParent(transform, false);
            cam = Camera.main;
            if (cam == null)
            {
                var cgo = new GameObject("Main Camera") { tag = "MainCamera" };
                cam = cgo.AddComponent<Camera>();
                cgo.AddComponent<AudioListener>();
            }
            cam.transform.SetParent(camRig, false);
            cam.orthographic = true;
            cam.orthographicSize = 4.2f;
            cam.nearClipPlane = 0.1f;
            cam.farClipPlane = 100f;
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(0.07f, 0.08f, 0.12f);
            // 쿼터뷰: 위에서 35도, 45도 돌린 시점
            camRig.rotation = Quaternion.Euler(35f, -45f, 0f);
            camRig.position = new Vector3(0, 0.6f, 0) - camRig.forward * 20f;
            camBase = camRig.position;

            sun = new GameObject("Sun").AddComponent<Light>();
            sun.transform.SetParent(transform, false);
            sun.type = LightType.Directional;
            sun.transform.rotation = Quaternion.Euler(50f, -30f, 0f);
            sun.intensity = 1.15f;
            sun.color = new Color(1f, 0.96f, 0.88f);
            sun.shadows = LightShadows.Soft;
            sun.shadowStrength = 0.55f;
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(0.42f, 0.45f, 0.55f);
        }

        // ───────────────────────── 상태 반영 ─────────────────────────

        public void SetCharacter(Character c)
        {
            ch = c;
            if (c == null) return;
            if (heroClass != c.classId) BuildHero(c.classId);
            var a = c.activity;
            string zone = a == null ? data.zones[0].id : a.type == "gather" ? data.ZoneOfNode(a.nodeId).id : (a.zoneId ?? data.zones[0].id);
            if (zone != zoneId) BuildGround(zone);
            var key = a == null ? "idle" : $"{a.type}:{a.monsterId}:{a.nodeId}";
            if (key != activityKey)
            {
                activityKey = key;
                BuildActivity(a);
            }
            if (lastLevel >= 0 && c.level > lastLevel) pendingLevelUp = true;
            lastLevel = c.level;
        }

        void BuildHero(string classId)
        {
            if (hero != null) Destroy(hero);
            heroClass = classId;
            var def = data.Class(classId);
            classColor = EwData.Hex(def.color);
            hero = LoadModel("Models/hero_" + classId) ?? PrimitiveHero(classColor);
            hero.name = "Hero";
            hero.transform.SetParent(transform, false);
            hero.transform.position = HeroPos;
            Face(hero, FoePos);
        }

        void BuildActivity(Activity a)
        {
            StopAllCoroutines();
            if (foe != null) Destroy(foe);
            if (node != null) Destroy(node);
            foe = null; node = null;
            busy = false;
            if (hero != null) hero.transform.position = HeroPos;
            if (a == null) return;
            if (a.type == "hunt")
            {
                var m = data.Monster(a.monsterId);
                if (m == null) return;
                SpawnFoe(m);
            }
            else if (a.type == "gather")
            {
                var n = data.Node(a.nodeId);
                node = Prop(n?.skill ?? "mining", data.ZoneOfNode(a.nodeId));
                node.transform.SetParent(transform, false);
                node.transform.position = FoePos;
            }
            nextSwing = Time.time + 0.6f;
            nextStrike = Time.time + 2f;
        }

        void SpawnFoe(MonsterDef m)
        {
            var col = EwData.Hex(m.color);
            foe = LoadModel("Models/mon_" + m.id) ?? PrimitiveMonster(col, m.boss);
            foe.name = "Foe " + m.id;
            foe.transform.SetParent(transform, false);
            foe.transform.position = FoePos;
            Face(foe, HeroPos);
            foeMaxHp = foeHp = Mathf.Max(1, m.hp);
            if (m.boss) vfx.Aura(foe.transform, col, 0.9f, 18);
            StartCoroutine(Pop(foe.transform));
        }

        static void Face(GameObject go, Vector3 target)
        {
            var d = target - go.transform.position; d.y = 0;
            if (d.sqrMagnitude > 0.001f) go.transform.rotation = Quaternion.LookRotation(d);
        }

        GameObject LoadModel(string path)
        {
            var prefab = Resources.Load<GameObject>(path);
            if (prefab == null) return null;
            var go = Instantiate(prefab);
            EwMaterials.ToonifyModel(go);
            return go;
        }

        // ───────────────────────── 지형 ─────────────────────────

        void BuildGround(string id)
        {
            zoneId = id;
            if (groundRoot != null) Destroy(groundRoot);
            groundRoot = new GameObject("Ground");
            groundRoot.transform.SetParent(transform, false);
            var z = data.Zone(id) ?? data.zones[0];
            var g = EwData.Hex(z.ground);
            var accent = EwData.Hex(z.accent);
            var rnd = new System.Random(id.GetHashCode());
            const int N = 7;
            for (int x = -N; x <= N; x++)
                for (int y = -N; y <= N; y++)
                {
                    var t = GameObject.CreatePrimitive(PrimitiveType.Cube);
                    Destroy(t.GetComponent<Collider>());
                    t.transform.SetParent(groundRoot.transform, false);
                    float h = (float)rnd.NextDouble() * 0.06f;
                    t.transform.localPosition = new Vector3(x, -0.25f + h, y);
                    t.transform.localScale = new Vector3(0.98f, 0.5f, 0.98f);
                    float shade = ((x + y) & 1) == 0 ? 1f : 0.9f;
                    t.GetComponent<Renderer>().sharedMaterial = EwMaterials.Get(g * shade + new Color(0, 0, 0, 1));
                }
            // 주변 장식 (가운데 전투 자리는 비워 둔다)
            for (int i = 0; i < 26; i++)
            {
                var p = new Vector3((float)rnd.NextDouble() * 13 - 6.5f, 0, (float)rnd.NextDouble() * 13 - 6.5f);
                if (Mathf.Abs(p.x) < 3.2f && Mathf.Abs(p.z) < 2.2f) continue;
                var prop = rnd.NextDouble() < 0.6 ? Tree(accent, (float)rnd.NextDouble()) : Rock(g * 0.7f, (float)rnd.NextDouble());
                prop.transform.SetParent(groundRoot.transform, false);
                prop.transform.localPosition = p;
                prop.transform.localRotation = Quaternion.Euler(0, (float)rnd.NextDouble() * 360, 0);
            }
            cam.backgroundColor = Color.Lerp(g, Color.black, 0.75f);
        }

        static GameObject Part(PrimitiveType type, Transform parent, Vector3 pos, Vector3 scale, Color c)
        {
            var o = GameObject.CreatePrimitive(type);
            Object.Destroy(o.GetComponent<Collider>());
            o.transform.SetParent(parent, false);
            o.transform.localPosition = pos;
            o.transform.localScale = scale;
            o.GetComponent<Renderer>().sharedMaterial = EwMaterials.Get(c);
            return o;
        }

        // Sculta 로 만든 장식 (Tools/sculta → setup-pc models 단계 → Resources/Models/prop_*). 없으면 기본 도형을 쓴다
        static GameObject ScultaProp(string name, string tintMat, Color tint, float scale)
        {
            var prefab = Resources.Load<GameObject>("Models/" + name);
            if (prefab == null) return null;
            var go = Object.Instantiate(prefab);
            go.name = name;
            go.transform.localScale = Vector3.one * scale;
            foreach (var rend in go.GetComponentsInChildren<Renderer>())
            {
                var mats = rend.sharedMaterials;
                for (int i = 0; i < mats.Length; i++)
                {
                    var m = mats[i];
                    mats[i] = m != null && m.name.StartsWith(tintMat) ? EwMaterials.Get(tint) : EwMaterials.Get(m != null && m.HasProperty("_Color") ? m.color : Color.gray);
                }
                rend.sharedMaterials = mats;
            }
            return go;
        }

        static GameObject Tree(Color leaf, float r)
        {
            float s = 0.8f + r * 0.6f;
            var model = ScultaProp("prop_tree", "leaf", leaf, s);
            if (model != null) return model;
            var root = new GameObject("tree");
            Part(PrimitiveType.Cylinder, root.transform, new Vector3(0, 0.4f * s, 0), new Vector3(0.18f, 0.4f, 0.18f) * s, new Color(0.45f, 0.3f, 0.2f));
            Part(PrimitiveType.Sphere, root.transform, new Vector3(0, 1.1f * s, 0), new Vector3(0.9f, 0.8f, 0.9f) * s, leaf);
            Part(PrimitiveType.Sphere, root.transform, new Vector3(0.2f, 1.45f * s, 0.1f), new Vector3(0.6f, 0.55f, 0.6f) * s, Color.Lerp(leaf, Color.white, 0.15f));
            return root;
        }

        static GameObject Rock(Color c, float r)
        {
            float s = 0.4f + r * 0.5f;
            var model = ScultaProp("prop_rock", "stone", c, s * 0.8f);
            if (model != null) return model;
            var root = new GameObject("rock");
            Part(PrimitiveType.Sphere, root.transform, new Vector3(0, 0.15f * s, 0), new Vector3(1f, 0.6f, 0.8f) * s, c);
            return root;
        }

        GameObject Prop(string skill, ZoneDef z)
        {
            var root = new GameObject("node " + skill);
            var accent = EwData.Hex(z.accent);
            switch (skill)
            {
                case "woodcutting":
                    var t = Tree(accent, 0.8f); t.transform.SetParent(root.transform, false); break;
                case "fishing":
                    Part(PrimitiveType.Cylinder, root.transform, new Vector3(0, 0.02f, 0), new Vector3(1.6f, 0.02f, 1.6f), new Color(0.25f, 0.5f, 0.85f));
                    break;
                case "herbalism":
                    for (int i = 0; i < 5; i++)
                        Part(PrimitiveType.Sphere, root.transform, new Vector3(Mathf.Cos(i * 1.3f) * 0.35f, 0.15f, Mathf.Sin(i * 1.3f) * 0.35f), Vector3.one * 0.28f, Color.Lerp(accent, new Color(0.5f, 0.9f, 0.4f), 0.5f));
                    break;
                default: // mining
                    Part(PrimitiveType.Sphere, root.transform, new Vector3(0, 0.35f, 0), new Vector3(1.1f, 0.8f, 0.9f), new Color(0.45f, 0.45f, 0.5f));
                    Part(PrimitiveType.Cube, root.transform, new Vector3(0.2f, 0.65f, -0.2f), Vector3.one * 0.22f, new Color(0.5f, 0.85f, 1f));
                    break;
            }
            return root;
        }

        static GameObject PrimitiveHero(Color c)
        {
            var root = new GameObject("hero (primitive)");
            Part(PrimitiveType.Capsule, root.transform, new Vector3(0, 0.55f, 0), new Vector3(0.5f, 0.5f, 0.4f), c);
            Part(PrimitiveType.Sphere, root.transform, new Vector3(0, 1.25f, 0), Vector3.one * 0.5f, new Color(1f, 0.78f, 0.62f));
            return root;
        }

        static GameObject PrimitiveMonster(Color c, bool boss)
        {
            var root = new GameObject("monster (primitive)");
            float s = boss ? 1.8f : 1f;
            Part(PrimitiveType.Sphere, root.transform, new Vector3(0, 0.45f * s, 0), new Vector3(0.9f, 0.8f, 0.9f) * s, c);
            Part(PrimitiveType.Sphere, root.transform, new Vector3(-0.15f, 0.6f * s, 0.38f * s), Vector3.one * 0.12f, Color.white);
            Part(PrimitiveType.Sphere, root.transform, new Vector3(0.15f, 0.6f * s, 0.38f * s), Vector3.one * 0.12f, Color.white);
            return root;
        }

        // ───────────────────────── 전투 연출 ─────────────────────────

        void Update()
        {
            UpdateFloats();
            UpdateShake();
            if (pendingLevelUp && !Paused && hero != null)
            {
                pendingLevelUp = false;
                vfx.LevelUp(hero.transform.position);
                Float(hero.transform.position + Vector3.up * 2f, "LEVEL UP!", new Color(1f, 0.85f, 0.3f), 1.4f);
            }
            if (ch == null || ch.activity == null || hero == null || busy) return;
            if (Time.time < nextSwing) return;
            float interval = ch.derived != null && ch.derived.interval > 0 ? ch.derived.interval : data.Class(heroClass).interval;
            nextSwing = Time.time + Mathf.Max(0.5f, interval);
            if (ch.activity.type == "hunt" && foe != null) StartCoroutine(Attack());
            else if (ch.activity.type == "gather" && node != null) StartCoroutine(GatherSwing());
        }

        IEnumerator Attack()
        {
            busy = true;
            var strike = ch.derived?.skills?.strike;
            bool useStrike = strike != null && strike.IsSet && Time.time >= nextStrike;
            if (useStrike) nextStrike = Time.time + Mathf.Max(1f, strike.cd);
            bool ranged = heroClass == "mage" || heroClass == "ranger";

            // 앞으로 내딛기 (근접은 크게, 원거리는 살짝)
            var start = HeroPos;
            var lunge = Vector3.Lerp(HeroPos, FoePos, ranged ? 0.12f : 0.45f);
            yield return Move(hero.transform, start, lunge, 0.12f);
            if (foe == null || hero == null) { busy = false; yield break; }

            var from = hero.transform.position + Vector3.up * 0.9f;
            var to = foe.transform.position + Vector3.up * 0.6f;
            bool landed = false;
            System.Action onHit = () => landed = true;
            if (useStrike)
            {
                vfx.Strike(heroClass, from, to, classColor, onHit);
                var def = data.StrikeOf(heroClass);
                if (def != null) Float(hero.transform.position + Vector3.up * 2.1f, def.name, EwVfx.Lighten(classColor, 0.4f), 1.0f);
            }
            else if (ranged) vfx.Strike(heroClass, from, to, classColor, onHit);
            else landed = true;

            float wait = 0;
            while (!landed && wait < 1.5f) { wait += Time.deltaTime; yield return null; }
            if (foe != null)
            {
                // 연출용 피해량 (실제 결과는 서버 정산)
                float atk = ch.derived != null ? ch.derived.atk : 10;
                var m = data.Monster(ch.activity.monsterId);
                float dmg = Mathf.Max(1, atk - (m != null ? m.def * 0.5f : 0)) * Random.Range(0.85f, 1.15f);
                bool crit = Random.value < (ch.derived != null ? ch.derived.crit : 0.05f);
                if (crit) dmg *= 1.6f;
                if (useStrike) dmg *= Mathf.Max(1f, strike.mult);
                vfx.Hit(to, classColor, crit || useStrike);
                StartCoroutine(HitFlash(foe));
                Float(to + Vector3.up * 0.6f, Mathf.RoundToInt(dmg).ToString(), crit ? new Color(1f, 0.85f, 0.3f) : Color.white, crit ? 1.25f : 1f);
                foeHp -= dmg;
                if (foeHp <= 0) yield return KillFoe();
            }
            yield return Move(hero.transform, hero.transform.position, start, 0.18f);
            busy = false;
        }

        IEnumerator KillFoe()
        {
            var m = data.Monster(ch.activity.monsterId);
            var col = m != null ? EwData.Hex(m.color) : Color.white;
            var pos = foe.transform.position + Vector3.up * 0.5f;
            vfx.Kill(pos, col, m != null && m.boss);
            Destroy(foe);
            foe = null;
            // 마지막 피해 숫자와 겹치지 않도록 화면 오른쪽 · 위로 비켜 띄운다
            Float(pos + Vector3.up * 1.3f + cam.transform.right * 0.9f, "+EXP", new Color(0.6f, 0.85f, 1f), 0.9f);
            yield return new WaitForSeconds(0.7f);
            if (m != null && ch?.activity?.type == "hunt") SpawnFoe(m);
        }

        IEnumerator GatherSwing()
        {
            busy = true;
            var lunge = Vector3.Lerp(HeroPos, FoePos, 0.3f);
            yield return Move(hero.transform, HeroPos, lunge, 0.15f);
            if (node == null || ch?.activity == null) { busy = false; yield break; }
            var n = data.Node(ch.activity.nodeId);
            var z = data.ZoneOfNode(ch.activity.nodeId);
            vfx.Gather(node.transform.position + Vector3.up * 0.4f, EwData.Hex(z.accent));
            if (node != null) StartCoroutine(Pop(node.transform, 0.92f));
            if (n != null && Random.value < 0.35f) Float(node.transform.position + Vector3.up * 1.2f, "+" + n.name, new Color(0.7f, 1f, 0.7f), 0.8f);
            yield return Move(hero.transform, lunge, HeroPos, 0.2f);
            busy = false;
        }

        static IEnumerator Move(Transform t, Vector3 a, Vector3 b, float dur)
        {
            for (float k = 0; k < dur; k += Time.deltaTime)
            {
                if (t == null) yield break;
                t.position = Vector3.Lerp(a, b, Mathf.SmoothStep(0, 1, k / dur));
                yield return null;
            }
            if (t != null) t.position = b;
        }

        static IEnumerator Pop(Transform t, float squash = 0.6f)
        {
            if (t == null) yield break;
            var baseScale = Vector3.one;
            for (float k = 0; k < 0.25f; k += Time.deltaTime)
            {
                if (t == null) yield break;
                float s = Mathf.Lerp(squash, 1f, Mathf.SmoothStep(0, 1, k / 0.25f));
                t.localScale = new Vector3(2 - s, s, 2 - s) * 1f;
                yield return null;
            }
            if (t != null) t.localScale = baseScale;
        }

        static IEnumerator HitFlash(GameObject go)
        {
            if (go == null) yield break;
            EwMaterials.SetFlash(go, 0.85f);
            yield return new WaitForSeconds(0.08f);
            if (go != null) EwMaterials.SetFlash(go, 0f);
        }

        // ───────────────────────── 떠오르는 글자 ─────────────────────────

        public void Float(Vector3 pos, string text, Color color, float scale)
        {
            var go = new GameObject("float");
            go.transform.SetParent(transform, false);
            go.transform.position = pos;
            go.transform.rotation = cam.transform.rotation;
            var tm = go.AddComponent<TextMesh>();
            tm.font = EwFont.Get();
            go.GetComponent<MeshRenderer>().sharedMaterial = tm.font.material;
            tm.text = text;
            tm.color = color;
            tm.fontSize = 64;
            tm.characterSize = 0.045f * scale;
            tm.anchor = TextAnchor.MiddleCenter;
            tm.fontStyle = FontStyle.Bold;
            floats.Add(new FloatText { tm = tm, born = Time.time, life = 0.9f, vel = new Vector3(Random.Range(-0.2f, 0.2f), 1.6f, 0) });
        }

        void UpdateFloats()
        {
            for (int i = floats.Count - 1; i >= 0; i--)
            {
                var f = floats[i];
                float age = Time.time - f.born;
                if (f.tm == null || age > f.life)
                {
                    if (f.tm != null) Destroy(f.tm.gameObject);
                    floats.RemoveAt(i);
                    continue;
                }
                f.tm.transform.position += f.vel * Time.deltaTime;
                f.vel *= 0.92f;
                var c = f.tm.color; c.a = 1 - Mathf.Pow(age / f.life, 3); f.tm.color = c;
            }
        }

        // ───────────────────────── 카메라 흔들림 ─────────────────────────

        void OnShake(float amp, float dur)
        {
            if (Time.time + dur > shakeUntil || amp > shakeAmp)
            {
                shakeAmp = Mathf.Max(amp, Time.time < shakeUntil ? shakeAmp : 0);
                shakeDur = dur;
                shakeUntil = Time.time + dur;
            }
        }

        void UpdateShake()
        {
            if (Time.time < shakeUntil)
            {
                float k = (shakeUntil - Time.time) / Mathf.Max(0.01f, shakeDur);
                camRig.position = camBase + (Vector3)(Random.insideUnitCircle * shakeAmp * k);
            }
            else
            {
                camRig.position = camBase;
                shakeAmp = 0;
            }
        }

        /// <summary>테스트 · 디버그용: 지금 화면 상태</summary>
        public string Describe() =>
            $"zone {zoneId} · hero {heroClass} · foe {(foe != null ? foe.name : "-")} · node {(node != null ? node.name : "-")} · floats {floats.Count}";
    }
}
