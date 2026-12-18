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
using SpecialSoldier.Core;
using SpecialSoldier.Core.Vfx;
using SpecialSoldier.Core.World;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;
using UnityEngine.Rendering;
using Debug = UnityEngine.Debug;
using GraphicsQuality = SpecialSoldier.Core.Rendering.GraphicsQuality;   // UnityEngine.Rendering has a GraphicsTier too
using GraphicsDirector = SpecialSoldier.Rendering.GraphicsDirector;

namespace SpecialSoldier.PipelineEditor
{
    /// <summary>
    /// ULTIMATE GAME DEVELOPMENT CONTROL CENTER (Tools ▸ Special Soldier ▸ Control Center).
    /// Every button runs a real action; areas that are not built yet are listed under Roadmap with no button.
    /// Tabs: Overview, Asset Pipeline, Licenses, Audio, Performance, Tests, Build, Rendering (tiers), World (dressing), Gameplay (data checks),
    /// Characters (locomotion clips and prefab speeds), Roadmap.
    /// </summary>
    public sealed class ControlCenterWindow : EditorWindow
    {
        static readonly string[] Tabs = { "Overview", "Asset Pipeline", "Licenses", "Audio", "Performance", "Tests", "Build", "Rendering", "World", "Gameplay", "Characters", "Roadmap" };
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
        List<DressingRow> _dressing;
        int _rocks;
        string _dressingError = "";
        List<string> _gameplayProblems;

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
                case 7: RenderingTab(); break;
                case 8: WorldTab(); break;
                case 9: GameplayTab(); break;
                case 10: CharactersTab(); break;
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

        // Roadmap phase 9/10: graphics tiers and dynamic resolution (Core/Rendering/GraphicsQuality.cs, Runtime/Rendering/GraphicsDirector.cs)
        static void RenderingTab()
        {
            var rp = GraphicsSettings.defaultRenderPipeline;
            EditorGUILayout.LabelField("Pipeline asset", rp ? rp.name : "none (Built-in): tiers only change QualitySettings, vegetation and VFX");
            if (rp)
                EditorGUILayout.LabelField("Asset now", $"render scale {Prop(rp, "renderScale")}, shadows {Prop(rp, "shadowDistance")} m × " +
                                                         $"{Prop(rp, "shadowCascadeCount")}, MSAA {Prop(rp, "msaaSampleCount")}");
            var device = GraphicsDirector.Device();
            EditorGUILayout.LabelField("AUTO on this machine", $"{GraphicsQuality.Resolve("auto", device).ToString().ToUpperInvariant()} " +
                                       $"(GPU {SystemInfo.graphicsMemorySize} MB, {SystemInfo.processorCount} cores, Editor platform)");
            var s = SettingsStore.Current;
            EditorGUILayout.LabelField("Saved choice", $"{s.GraphicsId.ToUpperInvariant()}, dynamic resolution {(s.DynamicResolution ? "on" : "off")}");

            EditorGUILayout.Space();
            EditorGUILayout.LabelField("Tiers", EditorStyles.boldLabel);
            var running = Application.isPlaying && GraphicsDirector.I ? GraphicsDirector.I.Preset : null;
            foreach (var p in GraphicsQuality.All)
                EditorGUILayout.LabelField((running != null && running.Tier == p.Tier ? "▶ " : "   ") + p.Describe(), EditorStyles.miniLabel);
            using (new EditorGUILayout.HorizontalScope())
            {
                foreach (var id in GraphicsQuality.Ids)
                    using (new EditorGUI.DisabledScope(id == s.GraphicsId))
                        if (GUILayout.Button(id.ToUpperInvariant())) SettingsStore.Edit(x => x.GraphicsId = id);
                if (GUILayout.Button(s.DynamicResolution ? "Dynamic res: ON" : "Dynamic res: OFF")) SettingsStore.Edit(x => x.DynamicResolution = !x.DynamicResolution);
            }
            EditorGUILayout.LabelField("The buttons save the player setting (same as the pause menu); in Play mode they apply at once.", EditorStyles.miniLabel);

            EditorGUILayout.Space();
            var gd = Application.isPlaying ? GraphicsDirector.I : null;
            if (gd && gd.Governor != null)
            {
                var g = gd.Governor;
                EditorGUILayout.HelpBox($"Running {gd.Preset.Id.ToUpperInvariant()} (asked: {gd.SourceId}). Render scale {g.Scale * 100:0}% " +
                                        $"(range {gd.Preset.MinRenderScale * 100:0}–{gd.Preset.MaxRenderScale * 100:0}%), dynamic {(g.Enabled ? "on" : "off")}, " +
                                        $"{gd.ScaleChanges} scale changes. Frame {g.AverageMs:0.0} ms average, target {g.TargetMs:0.0} ms.", MessageType.Info);
            }
            else if (Application.isPlaying) EditorGUILayout.HelpBox("GraphicsDirector is not running (it starts after the first scene load; skipped in batch mode).", MessageType.Warning);
            else EditorGUILayout.LabelField("Enter Play mode to see the running tier and the dynamic render scale. Stopping play restores the asset values.");
        }

        static string Prop(object o, string name)
        {
            var v = o.GetType().GetProperty(name)?.GetValue(o);
            return v is IFormattable f ? f.ToString(null, System.Globalization.CultureInfo.InvariantCulture) : v?.ToString() ?? "?";
        }

        // Roadmap phase 7/10: the Blender props that replace web props (Core/World/WorldDressing.cs, PipelineDressing.cs)
        void WorldTab()
        {
            EditorGUILayout.LabelField("Pipeline meshes", EditorStyles.boldLabel);
            foreach (var m in WorldDressing.All)
                EditorGUILayout.LabelField(m.Name, PipelineDressing.Load(m.Name)
                    ? $"imported ({m.Sx:0.##} × {m.Sy:0.##} × {m.Sz:0.##} m)"
                    : "not imported: the scene builder keeps the web mesh");

            EditorGUILayout.Space();
            if (GUILayout.Button("Count what the next island build places"))
            {
                try
                {
                    _dressing = DressingReport.Count(DressingReport.Island());
                    _rocks = DressingReport.Rocks(IslandVegetation.Build());
                    _dressingError = "";
                }
                catch (Exception e) { _dressing = null; _dressingError = e.Message; }
            }
            if (_dressingError.Length > 0) EditorGUILayout.HelpBox(_dressingError, MessageType.Error);
            if (_dressing != null)
            {
                foreach (var r in _dressing) EditorGUILayout.LabelField("   " + r, EditorStyles.miniLabel);
                EditorGUILayout.LabelField($"Total: {_dressing.Sum(r => r.Pieces)} pieces for {_dressing.Sum(r => r.Props)} web props, " +
                                           $"plus {_rocks} instanced {WorldDressing.BasaltRock.Name} rocks. Colliders stay the web boxes.");
            }

            EditorGUILayout.Space();
            using (new EditorGUILayout.HorizontalScope())
            {
                using (new EditorGUI.DisabledScope(EditorApplication.isPlaying))
                    if (GUILayout.Button("Build Island Slice Scene") && !EditorApplication.ExecuteMenuItem("Special Soldier/Build Island Slice Scene"))
                        Debug.LogWarning("[ControlCenter] menu 'Special Soldier/Build Island Slice Scene' not found (the Slice editor assembly needs URP and AI Navigation)");
                if (GUILayout.Button("Open WORLD.md"))
                    EditorUtility.OpenWithDefaultApp(Path.GetFullPath(Path.Combine(PipelineData.ProjectDir, "..", "..", "docs", "game-dev", "unity-aaa", "pipeline", "WORLD.md")));
            }
        }

        // Roadmap phase 10: gameplay data, read-only (Core/GameplayReport.cs over WeaponTable, Campaign, Shop, EnemyType)
        void GameplayTab()
        {
            if (_gameplayProblems == null || GUILayout.Button("Check gameplay data again", GUILayout.Width(220)))
                _gameplayProblems = GameplayReport.Problems();
            if (_gameplayProblems.Count == 0) EditorGUILayout.HelpBox("No data problems: weapons, missions, enemies and shop items are consistent.", MessageType.Info);
            foreach (var p in _gameplayProblems) EditorGUILayout.HelpBox(p, MessageType.Error);

            EditorGUILayout.Space();
            EditorGUILayout.LabelField($"Weapons ({WeaponTable.All.Count}) — generated from apps/special-soldier/src/config/weapons.js (Tools~/gen-core-data.mjs)", EditorStyles.boldLabel);
            foreach (var w in GameplayReport.Weapons()) EditorGUILayout.LabelField("   " + w, EditorStyles.miniLabel);

            EditorGUILayout.Space();
            EditorGUILayout.LabelField($"Campaign ({Campaign.All.Length} missions)", EditorStyles.boldLabel);
            foreach (var m in GameplayReport.Missions()) EditorGUILayout.LabelField("   " + m, EditorStyles.miniLabel);

            EditorGUILayout.Space();
            EditorGUILayout.LabelField("Enemies", EditorStyles.boldLabel);
            foreach (var e in EnemyType.All)
                EditorGUILayout.LabelField("   " + string.Format(System.Globalization.CultureInfo.InvariantCulture,
                    "{0} ({1}) · {2:0} hp + {3:0} armour · {4:0} rpm, bursts {5}–{6} · sees {7:0} m · score {8}{9}",
                    e.Name, e.Id, e.Hp, e.Armor, e.Rpm, e.BurstMin, e.BurstMax, e.Vision, e.Score,
                    (e.Grenades ? " · grenades" : "") + (e.Vehicle ? " · vehicle" : "") + (e.Boss ? " · boss" : "")), EditorStyles.miniLabel);

            EditorGUILayout.Space();
            EditorGUILayout.LabelField("Difficulty", EditorStyles.boldLabel);
            foreach (var d in Difficulty.All)
                EditorGUILayout.LabelField("   " + string.Format(System.Globalization.CultureInfo.InvariantCulture,
                    "{0} · detect ×{1:0.##} · reaction ×{2:0.##} · enemy spread ×{3:0.##} · damage taken ×{4:0.##}", d.Label, d.Detect, d.React, d.Acc, d.Dmg), EditorStyles.miniLabel);

            EditorGUILayout.Space();
            EditorGUILayout.LabelField("Portal shop (PP; switched off in ranked play)", EditorStyles.boldLabel);
            foreach (var i in Shop.Items) EditorGUILayout.LabelField($"   {i.Name} / {i.Ko} · {i.Kind} · {i.Price} PP", EditorStyles.miniLabel);
            EditorGUILayout.LabelField("Read-only: change the web source (weapons.js, missions) and regenerate, so both editions stay the same.", EditorStyles.miniLabel);
        }

        // Roadmap phase 6/10: pipeline characters (Core/Pipeline/CharacterReport.cs, CharacterAnimatorBuilder, CharacterLocomotion)
        void CharactersTab()
        {
            var chars = _manifest?.Assets.Where(a => a.IsCharacter).ToList();
            if (chars == null) { EditorGUILayout.HelpBox("No manifest: " + _manifestError, MessageType.Warning); return; }
            if (chars.Count == 0) EditorGUILayout.HelpBox("The manifest has no characters. Run the Blender pipeline with --characters.", MessageType.Info);
            foreach (var a in chars)
            {
                EditorGUILayout.LabelField(a.Name, EditorStyles.boldLabel);
                EditorGUILayout.LabelField("   " + $"rig {a.Rig.Type}, {a.Rig.Bones} bones, ≤{a.Rig.MaxInfluences} influences, {a.Clips.Count} clips, tris {string.Join("/", a.LodTris)}", EditorStyles.miniLabel);
                foreach (var line in CharacterReport.StanceLines(a)) EditorGUILayout.LabelField("   " + line, EditorStyles.miniLabel);
                foreach (var p in CharacterReport.Problems(a)) EditorGUILayout.HelpBox(p, MessageType.Warning);

                bool fbx = AssetDatabase.LoadAssetAtPath<GameObject>($"{PipelineData.ArtRoot}/{a.Fbx}");
                bool controller = AssetDatabase.LoadAssetAtPath<RuntimeAnimatorController>(CharacterAnimatorBuilder.ControllerPath(a));
                var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(CharacterAnimatorBuilder.PrefabPath(a));
                EditorGUILayout.LabelField("   " + $"FBX {(fbx ? "imported" : "not imported")} · Animator {(controller ? "built" : "not built")} · prefab {(prefab ? "built" : "not built")}", EditorStyles.miniLabel);
                var loco = prefab ? prefab.GetComponentInChildren<Characters.CharacterLocomotion>(true) : null;
                if (prefab && !loco) EditorGUILayout.HelpBox("The prefab has no CharacterLocomotion: press Build Animator.", MessageType.Warning);
                if (loco)
                {
                    var drift = new[]
                    {
                        CharacterReport.SpeedMismatch(a, LocoStance.Stand, loco.standSpeeds),
                        CharacterReport.SpeedMismatch(a, LocoStance.Crouch, loco.crouchSpeeds),
                        CharacterReport.SpeedMismatch(a, LocoStance.Prone, loco.proneSpeeds),
                    }.Where(x => x != null).ToList();
                    if (drift.Count == 0) EditorGUILayout.LabelField("   prefab speeds match the manifest", EditorStyles.miniLabel);
                    foreach (var d in drift) EditorGUILayout.HelpBox(d, MessageType.Warning);
                }
                using (new EditorGUILayout.HorizontalScope())
                {
                    using (new EditorGUI.DisabledScope(!fbx))
                        if (GUILayout.Button("Build Animator", GUILayout.Width(130)))
                        {
                            bool ok = CharacterAnimatorBuilder.Build(a, out var msg);
                            if (ok) Debug.Log("[Pipeline] " + msg); else Debug.LogWarning("[Pipeline] " + msg);
                        }
                    using (new EditorGUI.DisabledScope(!prefab))
                        if (GUILayout.Button("Place prefab", GUILayout.Width(110)))
                        {
                            var go = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
                            var view = SceneView.lastActiveSceneView;
                            if (view) go.transform.position = view.pivot;
                            Undo.RegisterCreatedObjectUndo(go, "Place " + a.Name);
                            Selection.activeGameObject = go;
                        }
                }
                if (!fbx) EditorGUILayout.LabelField("   Import it first: Asset Pipeline ▸ Import changed.", EditorStyles.miniLabel);
            }

            EditorGUILayout.Space();
            if (Application.isPlaying)
            {
                var live = FindObjectsByType<Characters.CharacterLocomotion>(FindObjectsInactive.Exclude);
                EditorGUILayout.LabelField($"In play: {live.Length} CharacterLocomotion", EditorStyles.boldLabel);
                foreach (var l in live.Take(20))
                    EditorGUILayout.LabelField("   " + $"{l.name}: {l.stance}, {l.MeasuredSpeed:0.00} m/s", EditorStyles.miniLabel);
                Repaint();
            }
            else EditorGUILayout.LabelField("Enter Play mode to see each CharacterLocomotion's stance and measured speed.");
        }

        static void Roadmap()
        {
            EditorGUILayout.HelpBox(
                "Not built yet (no buttons until they do something real):\n" +
                "• VFX — needs com.unity.visualeffectgraph (Core rules: Core/Vfx/VfxRules.cs)\n" +
                "• Shaders — Shader Graph library\n" +
                "• Characters & animation — Animation Rigging, viewmodel (locomotion check: Characters tab)\n" +
                "• World / environment CGI — terrain & foliage painting tools (dressing counts: World tab)\n" +
                "• Gameplay data — editing (read-only checks: Gameplay tab; the data comes from the web source)\n" +
                "• Rendering — Shader Graph library, post-processing volumes (quality tiers: Rendering tab)\n" +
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
