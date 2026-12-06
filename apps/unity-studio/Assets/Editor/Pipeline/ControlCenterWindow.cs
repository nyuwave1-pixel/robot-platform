using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using SpecialSoldier.Core.Audio;
using SpecialSoldier.Core.Pipeline;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEditor.TestTools.TestRunner.Api;
using UnityEngine;
using UnityEngine.Networking;
using Debug = UnityEngine.Debug;

namespace SpecialSoldier.EditorTools.Pipeline
{
    /// <summary>
    /// SPECIAL SOLDIER Studio › Control Center. Every button runs a real action on this project; nothing here shows
    /// made-up numbers (a value that has not been measured shows "측정 전").
    /// </summary>
    public class ControlCenterWindow : EditorWindow
    {
        static readonly string[] Tabs =
        {
            "Overview", "Open Source", "Blender", "Asset Import", "Characters", "VFX", "SFX", "Materials",
            "World", "Gameplay Data", "Validation", "Performance", "Build", "Tests", "Report",
        };

        int _tab;
        Vector2 _scroll;
        readonly List<string> _log = new List<string>();

        // tab state
        string _repoUrl = "https://github.com/maximilianfeix/plinkfx";
        string _licenseResult = "";
        UnityWebRequest _licenseReq; string _licenseReqRepo;
        Dictionary<string, int> _overview;
        List<string> _validation;
        List<(string path, int systems, int maxParticles)> _vfx;
        List<(string path, string shader)> _badMaterials;
        string _perfLine = "측정 전";
        readonly List<string> _perfSamples = new List<string>();
        string _testResult = "실행 전";
        string _buildResult = "실행 전";

        const string RegistryPath = "../../docs/game-dev/aaa-pipeline/ASSET_SOURCE_REGISTRY.json";
        const string ReportPath = "../../docs/game-dev/aaa-pipeline/CONTROL_CENTER_REPORT.md";

        [MenuItem("SPECIAL SOLDIER/Control Center %#u")]
        public static void Open() => GetWindow<ControlCenterWindow>("Control Center").minSize = new Vector2(720, 460);

        void OnGUI()
        {
            EditorGUILayout.LabelField("ULTIMATE GAME DEVELOPMENT CONTROL CENTER", EditorStyles.boldLabel);
            using (new EditorGUILayout.HorizontalScope())
            {
                using (new EditorGUILayout.VerticalScope(GUILayout.Width(150)))
                    _tab = GUILayout.SelectionGrid(_tab, Tabs, 1);
                using (var sv = new EditorGUILayout.ScrollViewScope(_scroll))
                {
                    _scroll = sv.scrollPosition;
                    switch (_tab)
                    {
                        case 0: OverviewTab(); break;
                        case 1: OpenSourceTab(); break;
                        case 2: BlenderTab(); break;
                        case 3: ImportTab(); break;
                        case 4: CharactersTab(); break;
                        case 5: VfxTab(); break;
                        case 6: SfxTab(); break;
                        case 7: MaterialsTab(); break;
                        case 8: WorldTab(); break;
                        case 9: DataTab(); break;
                        case 10: ValidationTab(); break;
                        case 11: PerformanceTab(); break;
                        case 12: BuildTab(); break;
                        case 13: TestsTab(); break;
                        case 14: ReportTab(); break;
                    }
                }
            }
            if (_log.Count > 0)
            {
                EditorGUILayout.Space();
                EditorGUILayout.LabelField("Log", EditorStyles.miniBoldLabel);
                foreach (var l in _log.Skip(Math.Max(0, _log.Count - 6))) EditorGUILayout.LabelField(l, EditorStyles.miniLabel);
            }
        }

        void Log(string s) { _log.Add($"{DateTime.Now:HH:mm:ss} {s}"); Debug.Log("[ControlCenter] " + s); Repaint(); }

        // ---------------------------------------------------------------- 1 overview
        void OverviewTab()
        {
            if (GUILayout.Button("Count project assets") || _overview == null) _overview = CountAssets();
            EditorGUILayout.LabelField("Unity", Application.unityVersion);
            EditorGUILayout.LabelField("Render pipeline", UnityEngine.Rendering.GraphicsSettings.defaultRenderPipeline ? UnityEngine.Rendering.GraphicsSettings.defaultRenderPipeline.name : "Built-in");
            foreach (var kv in _overview) EditorGUILayout.LabelField(kv.Key, kv.Value.ToString());
            var m = UnityManifest.Load();
            EditorGUILayout.LabelField("Blender assets synced", m.assets.Count + (string.IsNullOrEmpty(m.syncedAt) ? "" : $" (at {m.syncedAt}, Blender {m.blender})"));
        }

        static Dictionary<string, int> CountAssets()
        {
            int N(string filter) => AssetDatabase.FindAssets(filter, new[] { "Assets" }).Length;
            return new Dictionary<string, int>
            {
                ["Scenes"] = N("t:Scene"), ["Prefabs"] = N("t:Prefab"), ["Scripts"] = N("t:MonoScript"),
                ["Materials"] = N("t:Material"), ["Textures"] = N("t:Texture2D"), ["Models"] = N("t:Model"),
                ["Audio clips"] = N("t:AudioClip"), ["Animation clips"] = N("t:AnimationClip"),
                ["Animator controllers"] = N("t:AnimatorController"), ["ScriptableObjects"] = N("t:ScriptableObject"),
            };
        }

        // ---------------------------------------------------------------- 2 open source licence check
        void OpenSourceTab()
        {
            EditorGUILayout.HelpBox("GitHub 저장소의 LICENSE 를 실제로 받아 분류합니다. GPL 은 학습용(코드 복사 금지), Unity Companion 은 Unity 전용, 비상업/불명은 사용 금지.", MessageType.Info);
            _repoUrl = EditorGUILayout.TextField("GitHub URL", _repoUrl);
            using (new EditorGUI.DisabledScope(_licenseReq != null))
                if (GUILayout.Button("Fetch LICENSE and classify")) FetchLicense(_repoUrl);
            if (!string.IsNullOrEmpty(_licenseResult)) EditorGUILayout.HelpBox(_licenseResult, MessageType.None);
            if (File.Exists(RegistryPath) && GUILayout.Button("Open ASSET_SOURCE_REGISTRY.json")) EditorUtility.OpenWithDefaultApp(Path.GetFullPath(RegistryPath));
        }

        void FetchLicense(string url)
        {
            var parts = url.Trim().TrimEnd('/').Replace("https://github.com/", "").Split('/');
            if (parts.Length < 2) { _licenseResult = "owner/repo 형식의 GitHub URL 이 필요합니다"; return; }
            _licenseReqRepo = parts[0] + "/" + parts[1];
            TryLicense(new Queue<string>(new[] { "LICENSE", "LICENSE.md", "LICENSE.txt", "COPYING", "UNLICENSE" }
                .SelectMany(f => new[] { $"https://raw.githubusercontent.com/{_licenseReqRepo}/HEAD/{f}" })));
        }

        void TryLicense(Queue<string> urls)
        {
            if (urls.Count == 0) { _licenseResult = $"{_licenseReqRepo}: LICENSE 파일 없음 → Unknown (사용 금지)"; _licenseReq = null; Repaint(); return; }
            var u = urls.Dequeue();
            _licenseReq = UnityWebRequest.Get(u);
            _licenseReq.SendWebRequest().completed += _ =>
            {
                var req = _licenseReq;
                if (req.result != UnityWebRequest.Result.Success) { req.Dispose(); TryLicense(urls); return; }
                var text = req.downloadHandler.text; req.Dispose(); _licenseReq = null;
                var c = LicenseClassifier.Classify(text);
                _licenseResult = $"{_licenseReqRepo}: {c} — 상업 사용 {(LicenseClassifier.CommercialUseAllowed(c) ? "가능" : "불가")}, 코드 복사 {(LicenseClassifier.MayCopyCode(c) ? "가능(고지 필요)" : "불가")}\nsource: {u}";
                AppendRegistry(_licenseReqRepo, c, u);
                Log(_licenseResult.Split('\n')[0]);
            };
        }

        static void AppendRegistry(string repo, LicenseClass c, string url)
        {
            // minimal, append-only JSON lines file next to the curated registry, so a check never rewrites hand-written data
            var p = Path.ChangeExtension(RegistryPath, null) + ".checks.jsonl";
            Directory.CreateDirectory(Path.GetDirectoryName(p)!);
            File.AppendAllText(p, $"{{\"repo\":\"{repo}\",\"class\":\"{c}\",\"licenseUrl\":\"{url}\",\"checkedAt\":\"{DateTime.UtcNow:yyyy-MM-ddTHH:mm:ssZ}\"}}\n");
        }

        // ---------------------------------------------------------------- 3 blender
        static string PipelineDir => Path.GetFullPath("BlenderPipeline~");

        static string FindBlender()
        {
            var env = Environment.GetEnvironmentVariable("BLENDER_EXE");
            if (!string.IsNullOrEmpty(env) && File.Exists(env)) return env;
            var pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            var dir = Path.Combine(pf, "Blender Foundation");
            if (Directory.Exists(dir))
                foreach (var d in Directory.GetDirectories(dir).OrderByDescending(x => x))
                    if (File.Exists(Path.Combine(d, "blender.exe"))) return Path.Combine(d, "blender.exe");
            if (File.Exists("/Applications/Blender.app/Contents/MacOS/Blender")) return "/Applications/Blender.app/Contents/MacOS/Blender";
            return null;
        }

        void BlenderTab()
        {
            var blender = FindBlender();
            EditorGUILayout.LabelField("Blender", blender ?? "없음 (BLENDER_EXE 설정 또는 python + bpy 사용)");
            EditorGUILayout.LabelField("Pipeline", PipelineDir);
            using (new EditorGUILayout.HorizontalScope())
            {
                if (GUILayout.Button("Build changed assets")) RunPipeline(blender, "build");
                if (GUILayout.Button("Force rebuild all")) RunPipeline(blender, "build --force");
                if (GUILayout.Button("Sync to Unity")) RunPython("scripts/sync_unity.py", "");
            }
            var report = Path.Combine(PipelineDir, "exports", "report.json");
            if (File.Exists(report)) EditorGUILayout.HelpBox(File.ReadAllText(report).Split('\n').Take(12).Aggregate((a, b) => a + "\n" + b), MessageType.None);
            AssetTable();
        }

        void AssetTable()
        {
            var m = UnityManifest.Load();
            foreach (var a in m.assets)
            {
                var fbx = $"{a.unityFolder}/{a.name}.fbx";
                var imported = AssetDatabase.LoadAssetAtPath<GameObject>(fbx) != null;
                var prefab = AssetDatabase.LoadAssetAtPath<GameObject>($"{BlenderAssetPostprocessor.PrefabFolder}/{char.ToUpper(a.category[0]) + a.category.Substring(1)}/{a.name}.prefab") != null;
                EditorGUILayout.LabelField(a.name, $"{a.category} · LOD {string.Join("/", a.lodTriangles)} tris · bones {a.bones} · clips {a.clips.Length} · " +
                    $"{(imported ? "imported" : "NOT imported")} · {(prefab ? "prefab" : "no prefab")} · {a.sha256.Substring(0, 8)}");
            }
        }

        void RunPipeline(string blender, string args)
        {
            var script = Path.Combine(PipelineDir, "scripts", "pipeline.py");
            if (blender != null) Run(blender, $"-b --factory-startup -P \"{script}\" -- {args}");
            else RunPython("scripts/pipeline.py", args);
        }

        void RunPython(string rel, string args)
        {
            var py = Application.platform == RuntimePlatform.WindowsEditor ? "python" : "python3";
            Run(py, $"\"{Path.Combine(PipelineDir, rel)}\" {args}");
        }

        void Run(string exe, string args)
        {
            try
            {
                var psi = new ProcessStartInfo(exe, args) { UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true, CreateNoWindow = true, WorkingDirectory = PipelineDir };
                using var p = Process.Start(psi);
                var outText = p!.StandardOutput.ReadToEnd(); var err = p.StandardError.ReadToEnd();
                p.WaitForExit();
                var last = (outText + err).Trim().Split('\n').LastOrDefault() ?? "";
                Log($"{Path.GetFileName(exe)} exit {p.ExitCode}: {last}");
                AssetDatabase.Refresh();
            }
            catch (Exception e) { Log($"{exe} 실행 실패: {e.Message}"); }
        }

        // ---------------------------------------------------------------- 4 import
        void ImportTab()
        {
            EditorGUILayout.HelpBox("FBX 임포트 설정·LOD·콜라이더는 임포트 때 자동 적용됩니다. 여기서는 머티리얼·프리팹·애니메이터를 해시가 바뀐 것만 다시 만듭니다.", MessageType.Info);
            if (GUILayout.Button("Generate changed prefabs")) Log("generated: " + string.Join(", ", BlenderAssetPostprocessor.GenerateFromManifest(false)));
            if (GUILayout.Button("Regenerate all prefabs")) Log("generated: " + string.Join(", ", BlenderAssetPostprocessor.GenerateFromManifest(true)));
            if (GUILayout.Button("Reimport Assets/Art")) { AssetDatabase.ImportAsset("Assets/Art", ImportAssetOptions.ImportRecursive | ImportAssetOptions.ForceUpdate); Log("reimported Assets/Art"); }
            EditorGUILayout.LabelField("Addressables", "패키지 미설치 — 설치 후 그룹 지정 예정 (지금은 하지 않음)");
            AssetTable();
        }

        // ---------------------------------------------------------------- 5 characters
        void CharactersTab()
        {
            foreach (var g in AssetDatabase.FindAssets("t:AnimatorController", new[] { "Assets" }))
            {
                var path = AssetDatabase.GUIDToAssetPath(g);
                var ac = AssetDatabase.LoadAssetAtPath<UnityEditor.Animations.AnimatorController>(path);
                var states = ac.layers.SelectMany(l => l.stateMachine.states).Select(s => s.state.name);
                using (new EditorGUILayout.HorizontalScope())
                {
                    EditorGUILayout.LabelField(path, string.Join(", ", states));
                    if (GUILayout.Button("Select", GUILayout.Width(60))) Selection.activeObject = ac;
                }
            }
            foreach (var a in UnityManifest.Load().assets.Where(x => x.bones > 0))
                EditorGUILayout.LabelField(a.name, $"{a.bones} bones · clips {string.Join(", ", a.clips)}");
        }

        // ---------------------------------------------------------------- 6 vfx
        void VfxTab()
        {
            if (GUILayout.Button("Scan prefabs for particle systems")) _vfx = ScanVfx();
            if (_vfx == null) { EditorGUILayout.LabelField("스캔 전"); return; }
            EditorGUILayout.LabelField("Total", $"{_vfx.Count} prefabs · {_vfx.Sum(v => v.systems)} systems · {_vfx.Sum(v => v.maxParticles)} max particles");
            foreach (var v in _vfx.OrderByDescending(v => v.maxParticles))
                EditorGUILayout.LabelField(v.path, $"{v.systems} systems · maxParticles {v.maxParticles}");
        }

        static List<(string, int, int)> ScanVfx()
        {
            var r = new List<(string, int, int)>();
            foreach (var g in AssetDatabase.FindAssets("t:Prefab", new[] { "Assets" }))
            {
                var p = AssetDatabase.GUIDToAssetPath(g);
                var go = AssetDatabase.LoadAssetAtPath<GameObject>(p);
                var ps = go ? go.GetComponentsInChildren<ParticleSystem>(true) : new ParticleSystem[0];
                if (ps.Length > 0) r.Add((p, ps.Length, ps.Sum(x => x.main.maxParticles)));
            }
            return r;
        }

        // ---------------------------------------------------------------- 7 sfx
        void SfxTab()
        {
            EditorGUILayout.LabelField("Footstep takes (Resources/Audio/Footsteps)", EditorStyles.boldLabel);
            foreach (FootSurface s in Enum.GetValues(typeof(FootSurface)))
            {
                int n = 0;
                for (int k = 1; k <= FootSurfaces.Takes; k++) if (Resources.Load<AudioClip>($"Audio/Footsteps/{FootSurfaces.ClipBase(s)}-{k}")) n++;
                EditorGUILayout.LabelField(s.ToString(), n == 0 ? (s == FootSurface.Gravel ? "0 — 기존 step_gravel 사용" : "없음 → gravel 대체") : $"{n}/{FootSurfaces.Takes}");
            }
            EditorGUILayout.LabelField("Audio clips in project", AssetDatabase.FindAssets("t:AudioClip", new[] { "Assets" }).Length.ToString());
            if (Application.isPlaying)
            {
                var fx = Type.GetType("SpecialSoldier.SliceFx, SpecialSoldier.Runtime");
                if (fx != null)
                    foreach (var name in new[] { "Steps", "Shots", "Impacts", "Sounds", "VoicesDropped", "LastStepSurface" })
                    {
                        var v = fx.GetProperty(name)?.GetValue(null) ?? fx.GetField(name)?.GetValue(null);
                        EditorGUILayout.LabelField("SliceFx." + name, v?.ToString() ?? "-");
                    }
                Repaint();
            }
            else EditorGUILayout.LabelField("Play 모드에서 SliceFx 카운터를 보여줍니다");
        }

        // ---------------------------------------------------------------- 8 materials
        void MaterialsTab()
        {
            if (GUILayout.Button("Find materials with missing or error shaders")) _badMaterials = ScanMaterials();
            if (_badMaterials == null) { EditorGUILayout.LabelField("스캔 전"); return; }
            EditorGUILayout.LabelField($"{_badMaterials.Count} problem material(s)");
            foreach (var (path, shader) in _badMaterials)
                using (new EditorGUILayout.HorizontalScope())
                {
                    EditorGUILayout.LabelField(path, shader);
                    if (GUILayout.Button("Select", GUILayout.Width(60))) Selection.activeObject = AssetDatabase.LoadAssetAtPath<Material>(path);
                }
        }

        static List<(string, string)> ScanMaterials()
        {
            var r = new List<(string, string)>();
            foreach (var g in AssetDatabase.FindAssets("t:Material", new[] { "Assets" }))
            {
                var p = AssetDatabase.GUIDToAssetPath(g);
                var m = AssetDatabase.LoadAssetAtPath<Material>(p);
                if (!m || !m.shader) r.Add((p, "missing shader"));
                else if (m.shader.name == "Hidden/InternalErrorShader") r.Add((p, "error shader"));
                else if (!m.shader.isSupported) r.Add((p, m.shader.name + " (unsupported)"));
            }
            return r;
        }

        // ---------------------------------------------------------------- 9 world
        void WorldTab()
        {
            foreach (var s in EditorBuildSettings.scenes)
                using (new EditorGUILayout.HorizontalScope())
                {
                    EditorGUILayout.LabelField(s.path, s.enabled ? "in build" : "disabled");
                    if (GUILayout.Button("Open", GUILayout.Width(60)) && EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) EditorSceneManager.OpenScene(s.path);
                }
            var scene = EditorSceneManager.GetActiveScene();
            var roots = scene.GetRootGameObjects();
            EditorGUILayout.LabelField("Active scene", $"{scene.path} · {roots.Length} roots · {roots.Sum(r => r.GetComponentsInChildren<Transform>(true).Length)} objects");
            EditorGUILayout.LabelField("Terrains", roots.Sum(r => r.GetComponentsInChildren<Terrain>(true).Length).ToString());
            EditorGUILayout.LabelField("Lights", roots.Sum(r => r.GetComponentsInChildren<Light>(true).Length).ToString());
            EditorGUILayout.LabelField("LOD groups", roots.Sum(r => r.GetComponentsInChildren<LODGroup>(true).Length).ToString());
        }

        // ---------------------------------------------------------------- 10 gameplay data
        void DataTab()
        {
            var byType = AssetDatabase.FindAssets("t:ScriptableObject", new[] { "Assets" })
                .Select(AssetDatabase.GUIDToAssetPath)
                .GroupBy(p => AssetDatabase.GetMainAssetTypeAtPath(p)?.Name ?? "?")
                .OrderBy(g => g.Key);
            foreach (var g in byType)
            {
                EditorGUILayout.LabelField(g.Key, g.Count().ToString(), EditorStyles.boldLabel);
                foreach (var p in g.Take(20))
                    if (GUILayout.Button(p, EditorStyles.miniButton)) Selection.activeObject = AssetDatabase.LoadMainAssetAtPath(p);
            }
        }

        // ---------------------------------------------------------------- 11 validation
        void ValidationTab()
        {
            if (GUILayout.Button("Run validation (missing scripts, references, naming, LOD chains)")) _validation = Validate();
            if (_validation == null) { EditorGUILayout.LabelField("실행 전"); return; }
            EditorGUILayout.LabelField(_validation.Count == 0 ? "문제 없음" : $"{_validation.Count} 문제");
            foreach (var v in _validation) EditorGUILayout.LabelField(v, EditorStyles.wordWrappedMiniLabel);
        }

        public static List<string> Validate()
        {
            var issues = new List<string>();
            foreach (var g in AssetDatabase.FindAssets("t:Prefab", new[] { "Assets" }))
            {
                var p = AssetDatabase.GUIDToAssetPath(g);
                var go = AssetDatabase.LoadAssetAtPath<GameObject>(p);
                if (!go) continue;
                foreach (var t in go.GetComponentsInChildren<Transform>(true))
                {
                    int missing = GameObjectUtility.GetMonoBehavioursWithMissingScriptCount(t.gameObject);
                    if (missing > 0) issues.Add($"{p}: {t.name} has {missing} missing script(s)");
                    foreach (var c in t.GetComponents<Component>())
                    {
                        if (!c) continue;
                        var so = new SerializedObject(c);
                        var it = so.GetIterator();
                        while (it.NextVisible(true))
                            if (it.propertyType == SerializedPropertyType.ObjectReference && !it.objectReferenceValue && it.objectReferenceInstanceIDValue != 0)
                                issues.Add($"{p}: {t.name}.{c.GetType().Name}.{it.propertyPath} → missing reference");
                    }
                }
            }
            foreach (var a in UnityManifest.Load().assets)
            {
                if (!AssetNaming.IsValidAssetName(a.name, a.category, out var why)) issues.Add($"{a.name}: {why}");
                issues.AddRange(LodPolicy.Check(a.name, a.lodTriangles).Where(_ => a.bones == 0));
                if (!File.Exists($"{a.unityFolder}/{a.name}.fbx")) issues.Add($"{a.name}: FBX missing in {a.unityFolder}");
            }
            return issues;
        }

        // ---------------------------------------------------------------- 12 performance
        void PerformanceTab()
        {
            if (!Application.isPlaying) { EditorGUILayout.HelpBox("Play 모드에서 실제 렌더 통계를 읽습니다. 지금 값: " + _perfLine, MessageType.Info); }
            else
            {
                _perfLine = $"{UnityStats.frameTime * 1000f:0.0} ms CPU frame · draw calls {UnityStats.drawCalls} · batches {UnityStats.batches} · " +
                            $"SetPass {UnityStats.setPassCalls} · tris {UnityStats.triangles} · verts {UnityStats.vertices}";
                EditorGUILayout.LabelField(_perfLine);
                if (GUILayout.Button("Record sample")) { _perfSamples.Add($"{DateTime.Now:HH:mm:ss} {EditorSceneManager.GetActiveScene().name}: {_perfLine}"); }
                Repaint();
            }
            foreach (var s in _perfSamples) EditorGUILayout.LabelField(s, EditorStyles.miniLabel);
            if (GUILayout.Button("Open Profiler")) EditorApplication.ExecuteMenuItem("Window/Analysis/Profiler");
        }

        // ---------------------------------------------------------------- 13 build
        void BuildTab()
        {
            EditorGUILayout.LabelField("Target", "Windows 64-bit (Builds/Win64)");
            if (GUILayout.Button("Build Windows player"))
            {
                var scenes = EditorBuildSettings.scenes.Where(s => s.enabled).Select(s => s.path).ToArray();
                var r = BuildPipeline.BuildPlayer(new BuildPlayerOptions
                {
                    scenes = scenes, locationPathName = "Builds/Win64/SpecialSoldier.exe", target = BuildTarget.StandaloneWindows64, options = BuildOptions.None,
                });
                _buildResult = $"{r.summary.result} · {r.summary.totalSize / (1024 * 1024)} MB · {r.summary.totalTime.TotalSeconds:0}s · errors {r.summary.totalErrors} · warnings {r.summary.totalWarnings}";
                Log("build: " + _buildResult);
            }
            EditorGUILayout.LabelField("Last build", _buildResult);
        }

        // ---------------------------------------------------------------- 14 tests
        void TestsTab()
        {
            using (new EditorGUILayout.HorizontalScope())
            {
                if (GUILayout.Button("Run EditMode tests")) RunTests(TestMode.EditMode);
                if (GUILayout.Button("Run PlayMode tests")) RunTests(TestMode.PlayMode);
            }
            EditorGUILayout.LabelField("Result", _testResult);
        }

        void RunTests(TestMode mode)
        {
            var api = CreateInstance<TestRunnerApi>();
            api.RegisterCallbacks(new TestCallbacks(this, mode));
            _testResult = $"{mode} 실행 중…";
            api.Execute(new ExecutionSettings(new Filter { testMode = mode }));
        }

        class TestCallbacks : ICallbacks
        {
            readonly ControlCenterWindow _w; readonly TestMode _mode;
            public TestCallbacks(ControlCenterWindow w, TestMode mode) { _w = w; _mode = mode; }
            public void RunStarted(ITestAdaptor testsToRun) { }
            public void RunFinished(ITestResultAdaptor r)
            {
                if (!_w) return;
                _w._testResult = $"{_mode}: passed {r.PassCount}, failed {r.FailCount}, skipped {r.SkipCount}, inconclusive {r.InconclusiveCount} ({r.Duration:0.0}s)";
                _w.Log(_w._testResult);
            }
            public void TestStarted(ITestAdaptor test) { }
            public void TestFinished(ITestResultAdaptor result) { }
        }

        // ---------------------------------------------------------------- 15 report
        void ReportTab()
        {
            if (GUILayout.Button("Write CONTROL_CENTER_REPORT.md"))
            {
                var path = WriteReport(this);
                Log("report: " + path);
            }
            if (File.Exists(ReportPath) && GUILayout.Button("Open report")) EditorUtility.OpenWithDefaultApp(Path.GetFullPath(ReportPath));
        }

        static string WriteReport(ControlCenterWindow w)
        {
            var sb = new StringBuilder();
            sb.AppendLine("# Control Center report").AppendLine();
            sb.AppendLine($"- written: {DateTime.Now:yyyy-MM-dd HH:mm} on {SystemInfo.deviceName.GetHashCode():X8} (machine hash, not the name)");
            sb.AppendLine($"- Unity {Application.unityVersion}, GPU {SystemInfo.graphicsDeviceName}, {SystemInfo.systemMemorySize} MB RAM").AppendLine();
            sb.AppendLine("## Assets");
            foreach (var kv in CountAssets()) sb.AppendLine($"- {kv.Key}: {kv.Value}");
            sb.AppendLine().AppendLine("## Blender pipeline");
            var m = UnityManifest.Load();
            sb.AppendLine($"synced {m.assets.Count} assets at {m.syncedAt} (Blender {m.blender})");
            foreach (var a in m.assets) sb.AppendLine($"- {a.name} ({a.category}) LOD {string.Join("/", a.lodTriangles)} tris, bones {a.bones}, clips {a.clips.Length}, {a.sha256.Substring(0, 12)}");
            var issues = Validate();
            sb.AppendLine().AppendLine($"## Validation: {issues.Count} issue(s)");
            foreach (var i in issues.Take(200)) sb.AppendLine("- " + i);
            var mats = ScanMaterials();
            sb.AppendLine().AppendLine($"## Materials with shader problems: {mats.Count}");
            foreach (var (p, s) in mats) sb.AppendLine($"- {p}: {s}");
            sb.AppendLine().AppendLine("## Performance samples");
            if (w._perfSamples.Count == 0) sb.AppendLine("측정 전 (Play 모드 › Performance › Record sample)");
            foreach (var s in w._perfSamples) sb.AppendLine("- " + s);
            sb.AppendLine().AppendLine($"## Tests\n{w._testResult}\n\n## Build\n{w._buildResult}");
            Directory.CreateDirectory(Path.GetDirectoryName(ReportPath)!);
            File.WriteAllText(ReportPath, sb.ToString());
            return Path.GetFullPath(ReportPath);
        }
    }
}
