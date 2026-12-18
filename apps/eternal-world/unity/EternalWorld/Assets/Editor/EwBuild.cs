using System;
using System.IO;
using System.Linq;
using EternalWorld.Boot;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace EternalWorld.EditorTools
{
    /// <summary>
    /// 프로젝트 설정 · 빌드. 메뉴(Eternal World/…) 또는 배치 모드로 실행한다.
    ///   Unity.exe -batchmode -quit -projectPath EternalWorld -executeMethod EternalWorld.EditorTools.EwBuild.Setup -logFile -
    ///   Unity.exe -batchmode -quit -projectPath EternalWorld -executeMethod EternalWorld.EditorTools.EwBuild.BuildWebGL -logFile -
    /// </summary>
    public static class EwBuild
    {
        const string ScenePath = "Assets/Scenes/Main.unity";

        static string BuildsDir => Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "Builds"));

        [MenuItem("Eternal World/1. Setup Project")]
        public static void Setup()
        {
            Log("setup start · Unity " + Application.unityVersion);

            // 플레이어 설정
            PlayerSettings.companyName = "Bitpark";
            PlayerSettings.productName = "ETERNAL WORLD";
            PlayerSettings.colorSpace = ColorSpace.Linear;
            PlayerSettings.runInBackground = true;
            PlayerSettings.defaultScreenWidth = 1280;
            PlayerSettings.defaultScreenHeight = 720;
            PlayerSettings.fullScreenMode = FullScreenMode.Windowed;
            PlayerSettings.resizableWindow = true;

            // WebGL: gzip 압축 + 서버 설정이 없어도 열리게 decompressionFallback
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Gzip;
            PlayerSettings.WebGL.decompressionFallback = true;
            PlayerSettings.WebGL.dataCaching = true;
            PlayerSettings.WebGL.exceptionSupport = WebGLExceptionSupport.ExplicitlyThrownExceptionsOnly;

            // 입력: 기존 Input Manager (StandaloneInputModule) — 0 = Input Manager
            SetProjectSetting("activeInputHandler", 0);

            // 씬: 비어 있는 씬 + GameBoot 하나 (나머지는 실행할 때 코드로 만든다)
            Directory.CreateDirectory(Path.Combine(Application.dataPath, "Scenes"));
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            new GameObject("GameBoot").AddComponent<GameBoot>();
            EditorSceneManager.SaveScene(scene, ScenePath);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };

            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Report();
            Log("setup done");
        }

        static void SetProjectSetting(string prop, int value)
        {
            var asset = AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/ProjectSettings.asset").FirstOrDefault();
            if (asset == null) { Log("ProjectSettings.asset not found"); return; }
            var so = new SerializedObject(asset);
            var p = so.FindProperty(prop);
            if (p == null) { Log("project setting not found: " + prop); return; }
            p.intValue = value;
            so.ApplyModifiedPropertiesWithoutUndo();
            Log($"{prop} = {value}");
        }

        /// <summary>들어 있는 리소스 점검 (모델 · 글꼴 · 데이터)</summary>
        [MenuItem("Eternal World/Report Resources")]
        public static void Report()
        {
            var data = Resources.Load<TextAsset>("ew_data");
            Log("ew_data.json: " + (data != null ? data.text.Length + " chars" : "MISSING (npm run export:unity)"));
            var models = Resources.LoadAll<GameObject>("Models");
            Log($"models: {models.Length} [{string.Join(", ", models.Select(m => m.name).OrderBy(n => n))}]");
            Log("font NotoSansKR: " + (Resources.Load<Font>("Fonts/NotoSansKR") != null ? "ok" : "MISSING (Tools/setup-pc.ps1)"));
            foreach (var s in new[] { "EW/Particle", "EW/Toon" })
                Log($"shader {s}: " + (Shader.Find(s) != null ? "ok" : "MISSING"));
            var vfx = Resources.LoadAll<UnityEngine.VFX.VisualEffectAsset>("VFX");
            Log($"VFX Graph assets: {vfx.Length} (없으면 Shuriken 으로 재생)");
            Log("WebGL module: " + (BuildPipeline.IsBuildTargetSupported(BuildTargetGroup.WebGL, BuildTarget.WebGL) ? "installed" : "NOT INSTALLED (Unity Hub → Add modules → WebGL Build Support)"));
        }

        [MenuItem("Eternal World/2. Build WebGL")]
        public static void BuildWebGL() => Build(BuildTarget.WebGL, BuildTargetGroup.WebGL, Path.Combine(BuildsDir, "WebGL"));

        [MenuItem("Eternal World/3. Build Windows")]
        public static void BuildWindows() => Build(BuildTarget.StandaloneWindows64, BuildTargetGroup.Standalone, Path.Combine(BuildsDir, "Win", "EternalWorld.exe"));

        static void Build(BuildTarget target, BuildTargetGroup group, string output)
        {
            if (!BuildPipeline.IsBuildTargetSupported(group, target))
            {
                Fail($"{target} 빌드 모듈이 설치되어 있지 않습니다 (Unity Hub → Installs → Add modules)");
                return;
            }
            if (!File.Exists(ScenePath)) Setup();
            Log($"build {target} → {output}");
            var opts = new BuildPlayerOptions
            {
                scenes = new[] { ScenePath },
                locationPathName = output,
                target = target,
                targetGroup = group,
                options = BuildOptions.None,
            };
            var report = BuildPipeline.BuildPlayer(opts);
            var s = report.summary;
            Log($"build {s.result} · {s.totalSize / 1024 / 1024} MB · {s.totalTime.TotalSeconds:0}s · errors {s.totalErrors} · warnings {s.totalWarnings}");
            if (s.result != BuildResult.Succeeded) Fail("build failed");
        }

        static void Log(string msg) => Debug.Log("[EW-BUILD] " + msg);

        static void Fail(string msg)
        {
            Debug.LogError("[EW-BUILD] " + msg);
            if (Application.isBatchMode) EditorApplication.Exit(1);
        }
    }

    /// <summary>Blender 에서 만든 모델 가져오기 설정 (애니메이션 · 카메라 · 조명 없음, 크기 1:1)</summary>
    public class EwModelImport : AssetPostprocessor
    {
        void OnPreprocessModel()
        {
            if (!assetPath.Replace('\\', '/').Contains("/Resources/Models/")) return;
            var mi = (ModelImporter)assetImporter;
            mi.globalScale = 1f;
            mi.useFileScale = true;
            mi.importAnimation = false;
            mi.importCameras = false;
            mi.importLights = false;
            mi.animationType = ModelImporterAnimationType.None;
            mi.isReadable = false;
            mi.meshCompression = ModelImporterMeshCompression.Medium;
            mi.materialImportMode = ModelImporterMaterialImportMode.ImportStandard;
        }
    }
}
