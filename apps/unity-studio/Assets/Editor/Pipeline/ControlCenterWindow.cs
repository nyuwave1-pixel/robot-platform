using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using SpecialSoldier.Audio;
using SpecialSoldier.Core.Audio;
using SpecialSoldier.Core.Net;
using SpecialSoldier.Core.Pipeline;
using SpecialSoldier.Core.Vfx;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;
using UnityEngine.Rendering;
using Debug = UnityEngine.Debug;

namespace SpecialSoldier.PipelineEditor
{
    /// <summary>
    /// ULTIMATE GAME DEVELOPMENT CONTROL CENTER (Tools ▸ Special Soldier ▸ Control Center).
    /// Every button runs a real action; areas that are not built yet are listed under Roadmap with no button.
    /// </summary>
    public sealed class ControlCenterWindow : EditorWindow
    {
        static readonly string[] Tabs = { "Overview", "Asset Pipeline", "Licenses", "Audio", "Performance", "Tests", "Build", "Roadmap" };
        static readonly string[] Recommended =
        {
            "com.unity.visualeffectgraph", "com.unity.animation.rigging", "com.unity.cinemachine", "com.unity.addressables", "com.unity.timeline",
        };

        int _tab;
        Vector2 _scroll;
        AssetManifest _manifest;
        string _manifestError;
        List<ImportPlanItem> _plan = new List<ImportPlanItem>();
        LicenseRegistry _registry;
        string _registryError;
        Dictionary<string, string> _packages = new Dictionary<string, string>();
        string _sceneReport = "";
        string _buildReport = "";

        // one external process at a time (Blender or dotnet), output shown live
        Process _proc;
        readonly StringBuilder _procOut = new StringBuilder();
        string _procName = "";

        [MenuItem("Tools/Special Soldier/Control Center", priority = 0)]
        public static void Open() => GetWindow<ControlCenterWindow>("Control Center").minSize = new Vector2(560, 420);

        void OnEnable() => Refresh();

        void OnDisable()
        {
            if (_proc != null && !_proc.HasExited) _proc.Kill();
        }

        void Refresh()
        {
            _manifest = PipelineData.LoadManifest(out _manifestError);
            _plan = _manifest != null ? ImportPlanner.Plan(_manifest, PipelineData.LoadImported(), PipelineData.FileHash) : new List<ImportPlanItem>();
            _registry = PipelineData.LoadRegistry(out _registryError);
            _packages.Clear();
            try
            {
                var m = (JsonObject)MiniJson.Parse(File.ReadAllText(Path.Combine(PipelineData.ProjectDir, "Packages", "manifest.json")));
                var deps = m.Obj("dependencies");
                if (deps != null) foreach (var k in deps.Keys) _packages[k] = deps.Str(k, "");
            }
            catch (Exception e) { _packages["(error)"] = e.Message; }
        }

        void Update()
        {
            if (_proc != null && _proc.HasExited)
            {
                _procOut.AppendLine($"[{_procName}] exited with code {_proc.ExitCode}");
                _proc.Dispose();
                _proc = null;
                if (_procName == "Blender") AssetDatabase.Refresh();
                Refresh();
                Repaint();
            }
            else if (_proc != null) Repaint();
        }

        void OnGUI()
        {
            EditorGUILayout.LabelField("ULTIMATE GAME DEVELOPMENT CONTROL CENTER", EditorStyles.boldLabel);
            _tab = GUILayout.Toolbar(_tab, Tabs);
            _scroll = EditorGUILayout.BeginScrollView(_scroll);
            switch (_tab)
            {
                case 0: Overview(); break;
                case 1: AssetPipeline(); break;
                case 2: Licenses(); break;
                case 3: AudioTab(); break;
                case 4: Performance(); break;
                case 5: Tests(); break;
                case 6: Build(); break;
                default: Roadmap(); break;
            }
            if (_procOut.Length > 0)
            {
                EditorGUILayout.Space();
                EditorGUILayout.LabelField(_proc != null ? $"{_procName} running…" : "Last process output", EditorStyles.boldLabel);
                var text = _procOut.ToString();
                if (text.Length > 6000) text = "…" + text.Substring(text.Length - 6000);
                EditorGUILayout.TextArea(text, GUILayout.MinHeight(120));
                if (_proc == null && GUILayout.Button("Clear output", GUILayout.Width(120))) _procOut.Clear();
            }
            EditorGUILayout.EndScrollView();
        }

        // ------------------------------------------------------------------ tabs

        void Overview()
        {
            EditorGUILayout.LabelField("Unity", Application.unityVersion);
            var rp = GraphicsSettings.defaultRenderPipeline;
            EditorGUILayout.LabelField("Render pipeline", rp ? $"{rp.GetType().Name} ({rp.name})" : "Built-in (no pipeline asset)");
            EditorGUILayout.LabelField("Color space", PlayerSettings.colorSpace.ToString());
            EditorGUILayout.LabelField("Pipeline assets", _manifest != null ? $"{_manifest.Assets.Count} (Blender {_manifest.Blender})" : _manifestError);
            EditorGUILayout.LabelField("Licence sources", _registry != null ? $"{_registry.Sources.Count}, {_registry.PolicyViolations().Count} policy problems" : _registryError);
            EditorGUILayout.Space();
            EditorGUILayout.LabelField("Recommended packages (install from Package Manager; not added automatically)", EditorStyles.boldLabel);
            foreach (var id in Recommended)
                EditorGUILayout.LabelField(id, _packages.TryGetValue(id, out var v) ? "installed " + v : "not installed");
            if (GUILayout.Button("Refresh", GUILayout.Width(120))) Refresh();
        }

        void AssetPipeline()
        {
            if (_manifest == null) { EditorGUILayout.HelpBox("No manifest: " + _manifestError + "\nRun the Blender pipeline first.", MessageType.Warning); }
            else
            {
                EditorGUILayout.LabelField($"{PipelineData.ManifestAsset} — {_manifest.Assets.Count} assets", EditorStyles.miniBoldLabel);
                foreach (var a in _manifest.Assets)
                {
                    var plan = _plan.FirstOrDefault(p => p.Name == a.Name);
                    var issues = AssetRules.Check(a);
                    int errors = issues.Count(i => i.Severity == Severity.Error), warns = issues.Count(i => i.Severity == Severity.Warning);
                    using (new EditorGUILayout.HorizontalScope())
                    {
                        EditorGUILayout.LabelField(a.Name, GUILayout.Width(170));
                        EditorGUILayout.LabelField(a.Category, GUILayout.Width(80));
                        EditorGUILayout.LabelField("tris " + string.Join("/", a.LodTris), GUILayout.Width(170));
                        EditorGUILayout.LabelField(plan.Action.ToString(), GUILayout.Width(80));
                        EditorGUILayout.LabelField(errors > 0 ? $"{errors} errors" : warns > 0 ? $"{warns} warnings" : "ok", GUILayout.Width(80));
                        if (GUILayout.Button("Place", GUILayout.Width(50))) Place(a);
                        if (a.IsCharacter && GUILayout.Button("Build Animator", GUILayout.Width(110)))
                        {
                            bool ok = CharacterAnimatorBuilder.Build(a, out var msg);
                            if (ok) Debug.Log("[Pipeline] " + msg); else Debug.LogWarning("[Pipeline] " + msg);
                        }
                    }
                    if (a.IsCharacter && a.Rig != null)
                        EditorGUILayout.LabelField($"   rig {a.Rig.Type}, {a.Rig.Bones} bones, clips {string.Join(", ", a.Clips.Select(c => c.Name + (c.Speed.HasValue ? $" {c.Speed:0.##}m/s" : "")))}", EditorStyles.miniLabel);
                    foreach (var i in issues.Where(i => i.Severity != Severity.Info)) EditorGUILayout.LabelField("   " + i, EditorStyles.miniLabel);
                }
                int todo = _plan.Count(p => p.Action == ImportAction.Import || p.Action == ImportAction.Reimport);
                using (new EditorGUI.DisabledScope(todo == 0))
                    if (GUILayout.Button($"Import changed ({todo})")) ImportChanged();
                foreach (var p in _plan.Where(p => p.Action == ImportAction.MissingFile || p.Action == ImportAction.Removed))
                    EditorGUILayout.HelpBox(p.ToString(), MessageType.Warning);
            }
            EditorGUILayout.Space();
            var blender = PipelineData.BlenderExe();
            using (new EditorGUI.DisabledScope(blender == null || _proc != null))
                if (GUILayout.Button("Run Blender pipeline (samples + characters, incremental)"))
                    Run("Blender", blender, $"--background --factory-startup --python \"{Path.Combine(PipelineData.BlenderDir, "run.py")}\" -- --samples --characters --previews \"{Path.Combine(PipelineData.BlenderDir, "previews")}\"");
            if (blender == null) EditorGUILayout.HelpBox("Blender not found: set BLENDER_EXE (tools/dev-env/setup.ps1 does it) and restart Unity.", MessageType.Info);
            using (new EditorGUILayout.HorizontalScope())
            {
                if (GUILayout.Button("Open previews folder")) EditorUtility.RevealInFinder(Path.Combine(PipelineData.BlenderDir, "previews"));
                if (GUILayout.Button("Refresh")) Refresh();
            }
        }

        void ImportChanged()
        {
            foreach (var p in _plan.Where(p => p.Action == ImportAction.Import || p.Action == ImportAction.Reimport))
            {
                var a = _manifest.Find(p.Name);
                AssetDatabase.ImportAsset($"{PipelineData.ArtRoot}/{a.Fbx}", ImportAssetOptions.ForceUpdate);
            }
            foreach (var p in _plan.Where(p => p.Action == ImportAction.Removed)) PipelineData.ForgetImported(p.Name);
            Refresh();
        }

        static void Place(ManifestAsset a)
        {
            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>($"{PipelineData.ArtRoot}/{a.Fbx}");
            if (!prefab) { Debug.LogWarning($"[Pipeline] {a.Fbx} is not imported yet"); return; }
            var go = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
            var view = SceneView.lastActiveSceneView;
            if (view) go.transform.position = view.pivot;
            Undo.RegisterCreatedObjectUndo(go, "Place " + a.Name);
            Selection.activeGameObject = go;
        }

        void Licenses()
        {
            if (_registry == null) { EditorGUILayout.HelpBox(_registryError, MessageType.Error); return; }
            foreach (var v in _registry.PolicyViolations()) EditorGUILayout.HelpBox(v, MessageType.Error);
            foreach (var s in _registry.Sources)
                using (new EditorGUILayout.HorizontalScope())
                {
                    EditorGUILayout.LabelField(s.Id, GUILayout.Width(200));
                    EditorGUILayout.LabelField(s.License, GUILayout.Width(170));
                    EditorGUILayout.LabelField(s.Decision.ToString(), GUILayout.Width(100));
                    EditorGUILayout.LabelField(_registry.CanShip(s.Id) ? "may ship" : "not in builds");
                }
            if (GUILayout.Button("Open ASSET_SOURCE_REGISTRY.json")) EditorUtility.OpenWithDefaultApp(PipelineData.RegistryPath);
        }

        void AudioTab()
        {
            int found = 0, total = 0;
            foreach (FootstepSet s in Enum.GetValues(typeof(FootstepSet)))
                for (int i = 0; i < Footsteps.ClipsPerSet; i++)
                {
                    total++;
                    if (Resources.Load<AudioClip>(new FootstepEvent(s, i, 1, 1).ResourcePath)) found++;
                }
            EditorGUILayout.LabelField("Footstep clips", $"{found}/{total} loadable from Resources");
            EditorGUILayout.LabelField("Play mode", Application.isPlaying
                ? $"FootstepAudio {(FootstepAudio.Active ? "active" : "not attached")}, {FootstepAudio.Played} steps, last {FootstepAudio.LastClip}"
                : "enter Play mode and walk on different surfaces to see steps here");
        }

        void Performance()
        {
            if (GUILayout.Button("Measure open scene")) _sceneReport = MeasureScene();
            if (_sceneReport.Length > 0) EditorGUILayout.HelpBox(_sceneReport, MessageType.None);
            if (Application.isPlaying)
                EditorGUILayout.HelpBox($"Last frame (Editor stats): {UnityStats.drawCalls} draw calls, {UnityStats.setPassCalls} SetPass, " +
                                        $"{UnityStats.triangles:N0} tris, {UnityStats.vertices:N0} verts", MessageType.Info);
            else EditorGUILayout.LabelField("Enter Play mode for live frame stats. Use the Profiler for timings that count.");

            EditorGUILayout.Space();
            EditorGUILayout.LabelField("VFX (VFXManager + VfxDirector)", EditorStyles.boldLabel);
            EditorGUILayout.LabelField($"VFXManager fixedTimeStep {UnityEngine.VFX.VFXManager.fixedTimeStep * 1000f:0.0} ms, maxDeltaTime {UnityEngine.VFX.VFXManager.maxDeltaTime * 1000f:0} ms, " +
                                       $"compute shaders {(SystemInfo.supportsComputeShaders ? "yes (VFX Graph can run)" : "no (Shuriken prefabs only)")}");
            if (Application.isPlaying)
            {
                var stats = Vfx.VfxManagerSetup.Snapshot();
                var q = Vfx.VfxDirector.Exists ? Vfx.VfxDirector.I.Quality : VfxQuality.High;
                EditorGUILayout.LabelField(VfxBatchReport.Summary(stats) + $", {Vfx.VfxManagerSetup.Flushes} flush(es) on scene unload");
                foreach (var w in VfxBatchReport.Warnings(stats, VfxBatchReport.GpuBudgetBytes(q))) EditorGUILayout.HelpBox(w, MessageType.Warning);
                EditorGUILayout.LabelField($"VfxDirector ({q}): {Vfx.VfxDirector.Spawned} spawned, {Vfx.VfxDirector.Culled} culled, {Vfx.VfxDirector.Missing} without prefab, {Vfx.VfxDirector.Recycled} recycled");
                using (new EditorGUILayout.HorizontalScope())
                    foreach (VfxQuality vq in System.Enum.GetValues(typeof(VfxQuality)))
                        if (GUILayout.Button(vq.ToString())) Vfx.VfxDirector.I.SetQuality(vq);
                using (new EditorGUILayout.HorizontalScope())
                {
                    if (GUILayout.Button("Test effects in front of the camera")) TestEffects();
                    if (GUILayout.Button("Flush empty VFX Graph batches")) Vfx.VfxManagerSetup.FlushNow();
                }
            }
        }

        static void TestEffects()
        {
            var cam = Camera.main;
            if (!cam) { UnityEngine.Debug.LogWarning("[VFX] no main camera"); return; }
            var t = cam.transform; var o = t.position + t.forward * 8f;
            var d = Vfx.VfxDirector.I;
            d.Play("muzzle.rifle", o - t.right * 3f, Quaternion.LookRotation(t.right));
            d.Play("impact.concrete", o - t.right * 1.5f, Quaternion.LookRotation(-t.forward));
            d.Play("impact.metal", o, Quaternion.LookRotation(-t.forward));
            d.Play("impact.sand", o + t.right * 1.5f, Quaternion.LookRotation(Vector3.up));
            d.Play("explosion.grenade", o + t.forward * 10f, Quaternion.identity);
            UnityEngine.Debug.Log($"[VFX] test burst: {Vfx.VfxDirector.Missing} ids without prefab so far (Tools ▸ Special Soldier ▸ VFX ▸ Build Blender VFX Prefabs)");
        }

        static string MeasureScene()
        {
            var renderers = FindObjectsByType<MeshRenderer>(FindObjectsInactive.Exclude);
            long tris = 0;
            var heavyNoLod = new List<string>();
            foreach (var r in renderers)
            {
                var mf = r.GetComponent<MeshFilter>();
                if (!mf || !mf.sharedMesh) continue;
                long t = 0;
                for (int s = 0; s < mf.sharedMesh.subMeshCount; s++) t += (long)mf.sharedMesh.GetIndexCount(s) / 3;
                tris += t;
                if (t > 5000 && !r.GetComponentInParent<LODGroup>()) heavyNoLod.Add($"{r.name} ({t:N0})");
            }
            var mats = renderers.SelectMany(r => r.sharedMaterials).Where(m => m).Distinct().Count();
            var lights = FindObjectsByType<Light>();
            int shadowed = lights.Count(l => l.shadows != LightShadows.None && l.lightmapBakeType != LightmapBakeType.Baked);
            var sb = new StringBuilder();
            sb.AppendLine($"{renderers.Length} mesh renderers, {tris:N0} triangles at full LOD, {mats} materials");
            sb.AppendLine($"{FindObjectsByType<LODGroup>().Length} LOD groups, {lights.Length} lights ({shadowed} with realtime shadows)");
            sb.AppendLine($"{FindObjectsByType<ParticleSystem>().Length} particle systems, {FindObjectsByType<AudioSource>().Length} audio sources");
            if (heavyNoLod.Count > 0) sb.Append("Over 5k tris without LOD: " + string.Join(", ", heavyNoLod.Take(12)));
            return sb.ToString().TrimEnd();
        }

        void Tests()
        {
            using (new EditorGUI.DisabledScope(_proc != null))
                if (GUILayout.Button("Run Core tests (dotnet test CoreTests~)"))
                    Run("dotnet", "dotnet", $"test \"{Path.Combine(PipelineData.ProjectDir, "CoreTests~")}\" --nologo");
            if (GUILayout.Button("Open Unity Test Runner (EditMode / PlayMode)"))
                EditorApplication.ExecuteMenuItem("Window/General/Test Runner");
            EditorGUILayout.HelpBox("Blender pipeline tests: python BlenderPipeline~/test_pipeline.py (bpy 5.3) or Blender --background --python.", MessageType.None);
        }

        void Build()
        {
            var scenes = EditorBuildSettings.scenes.Where(s => s.enabled).Select(s => s.path).ToArray();
            EditorGUILayout.LabelField("Scenes in Build Settings", scenes.Length.ToString());
            foreach (var s in scenes) EditorGUILayout.LabelField("   " + s, EditorStyles.miniLabel);
            using (new EditorGUI.DisabledScope(scenes.Length == 0 || EditorApplication.isPlaying))
                if (GUILayout.Button("Build Windows 64-bit (Builds/Windows/SpecialSoldier.exe)"))
                {
                    var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
                    {
                        scenes = scenes, locationPathName = "Builds/Windows/SpecialSoldier.exe", target = BuildTarget.StandaloneWindows64,
                    });
                    var sum = report.summary;
                    _buildReport = $"{sum.result}: {sum.totalSize / (1024 * 1024)} MB, {sum.totalTime.TotalSeconds:F0} s, {sum.totalErrors} errors, {sum.totalWarnings} warnings";
                    Debug.Log("[ControlCenter] build " + _buildReport);
                }
            if (_buildReport.Length > 0) EditorGUILayout.HelpBox(_buildReport, MessageType.Info);
            EditorGUILayout.HelpBox("Batch builds and tests for CI: run-batch.ps1 (Windows).", MessageType.None);
        }

        static void Roadmap()
        {
            EditorGUILayout.HelpBox(
                "Not built yet (no buttons until they do something real):\n" +
                "• VFX — needs com.unity.visualeffectgraph (Core rules: Core/Vfx/VfxRules.cs)\n" +
                "• Shaders — Shader Graph library\n" +
                "• Characters & animation — Animation Rigging, viewmodel\n" +
                "• World / environment CGI — terrain & foliage tools\n" +
                "• Gameplay data — ScriptableObject browser\n" +
                "• Rendering presets — quality tiers\n" +
                "• Multiplayer — Core/Net session exists; Runtime client not yet\n" +
                "Plan and status: docs/game-dev/unity-aaa/pipeline/DEVELOPMENT_ROADMAP.md", MessageType.Info);
        }

        // ------------------------------------------------------------------ processes

        void Run(string name, string exe, string args)
        {
            _procOut.Clear();
            _procName = name;
            _procOut.AppendLine($"> {exe} {args}");
            try
            {
                _proc = new Process
                {
                    StartInfo = new ProcessStartInfo(exe, args)
                    {
                        UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true, CreateNoWindow = true,
                        WorkingDirectory = PipelineData.ProjectDir,
                    },
                    EnableRaisingEvents = true,
                };
                _proc.OutputDataReceived += (_, e) => { if (e.Data != null) lock (_procOut) _procOut.AppendLine(e.Data); };
                _proc.ErrorDataReceived += (_, e) => { if (e.Data != null) lock (_procOut) _procOut.AppendLine(e.Data); };
                _proc.Start();
                _proc.BeginOutputReadLine();
                _proc.BeginErrorReadLine();
            }
            catch (Exception e)
            {
                _procOut.AppendLine($"could not start {exe}: {e.Message}");
                _proc = null;
            }
        }
    }
}
