using System.Collections.Generic;
using System.IO;
using System.Linq;
using SpecialSoldier.Characters;
using SpecialSoldier.Core.Pipeline;
using UnityEditor;
using UnityEditor.Animations;
using UnityEngine;

namespace SpecialSoldier.PipelineEditor
{
    /// <summary>
    /// For a pipeline character (manifest entry with a rig and clips): writes
    ///   &lt;Name&gt;.controller  one layer, states Stand / Crouch / Prone, each a 1D blend tree on "Speed" whose thresholds are
    ///                       the clips' authored ground speeds; "Stance" (int) switches state; "MotionScale" scales clip speed
    ///   &lt;Name&gt;.prefab      the imported model + Animator (this controller, the model's Humanoid avatar) + CharacterLocomotion
    /// next to the FBX. Run it again after a rebuild: both files are replaced, references to the prefab keep working.
    /// </summary>
    public static class CharacterAnimatorBuilder
    {
        public static string ControllerPath(ManifestAsset a) => $"{PipelineData.ArtRoot}/{a.Name}/{a.Name}.controller";
        public static string PrefabPath(ManifestAsset a) => $"{PipelineData.ArtRoot}/{a.Name}/{a.Name}.prefab";
        static string FbxPath(ManifestAsset a) => $"{PipelineData.ArtRoot}/{a.Fbx}";

        [MenuItem("Tools/Special Soldier/Pipeline/Build Animators for all characters")]
        public static void BuildAll()
        {
            var m = PipelineData.LoadManifest(out var err);
            if (m == null) { Debug.LogError("[Pipeline] " + err); return; }
            int n = 0;
            foreach (var a in m.Assets.Where(a => a.IsCharacter)) if (Build(a, out var msg)) n++; else Debug.LogWarning("[Pipeline] " + msg);
            Debug.Log($"[Pipeline] built Animator + prefab for {n} character(s)");
        }

        /// <summary>Returns false with a reason when the FBX is not imported yet or has no locomotion clips.</summary>
        public static bool Build(ManifestAsset a, out string message)
        {
            message = null;
            var loco = LocomotionSet.From(a);
            if (!loco.Has(LocoStance.Stand)) { message = $"{a.Name}: no Idle/Walk/Run clips with a speed"; return false; }
            var model = AssetDatabase.LoadAssetAtPath<GameObject>(FbxPath(a));
            if (!model) { message = $"{a.Name}: {FbxPath(a)} is not imported yet (Control Center ▸ Import changed)"; return false; }
            var clips = AssetDatabase.LoadAllAssetsAtPath(FbxPath(a)).OfType<AnimationClip>()
                .Where(c => !c.name.StartsWith("__preview__")).ToDictionary(c => c.name, c => c);

            var path = ControllerPath(a);
            AssetDatabase.DeleteAsset(path);
            var ctrl = AnimatorController.CreateAnimatorControllerAtPath(path);
            ctrl.AddParameter("Speed", AnimatorControllerParameterType.Float);
            ctrl.AddParameter("Stance", AnimatorControllerParameterType.Int);
            ctrl.AddParameter("MotionScale", AnimatorControllerParameterType.Float);
            ctrl.parameters = ctrl.parameters.Select(p => { if (p.name == "MotionScale") p.defaultFloat = 1f; return p; }).ToArray();

            var states = new Dictionary<LocoStance, AnimatorState>();
            foreach (var kv in loco.ByStance)
            {
                var state = ctrl.CreateBlendTreeInController(kv.Key.ToString(), out var tree, 0);
                tree.blendType = BlendTreeType.Simple1D;
                tree.blendParameter = "Speed";
                tree.useAutomaticThresholds = false;
                foreach (var c in kv.Value)
                {
                    if (!clips.TryGetValue(c.Name, out var clip)) { message = $"{a.Name}: clip {c.Name} missing in the imported FBX"; return false; }
                    tree.AddChild(clip, c.Speed.Value);
                }
                state.speedParameter = "MotionScale";
                state.speedParameterActive = true;
                states[kv.Key] = state;
            }
            var sm = ctrl.layers[0].stateMachine;
            sm.defaultState = states[LocoStance.Stand];
            foreach (var from in states)
                foreach (var to in states.Where(s => s.Key != from.Key))
                {
                    var t = from.Value.AddTransition(to.Value);
                    t.hasExitTime = false;
                    t.duration = to.Key == LocoStance.Prone || from.Key == LocoStance.Prone ? 0.45f : 0.2f;
                    t.AddCondition(AnimatorConditionMode.Equals, (int)to.Key, "Stance");
                }
            EditorUtility.SetDirty(ctrl);

            var go = (GameObject)PrefabUtility.InstantiatePrefab(model);
            try
            {
                var anim = go.GetComponent<Animator>() ?? go.AddComponent<Animator>();
                anim.runtimeAnimatorController = ctrl;
                anim.applyRootMotion = false;   // clips are in place; the game moves the character
                anim.cullingMode = AnimatorCullingMode.CullUpdateTransforms;
                var avatar = AssetDatabase.LoadAllAssetsAtPath(FbxPath(a)).OfType<Avatar>().FirstOrDefault();
                if (avatar) anim.avatar = avatar;
                var drive = go.GetComponent<CharacterLocomotion>() ?? go.AddComponent<CharacterLocomotion>();
                drive.standSpeeds = Speeds(loco, LocoStance.Stand);
                drive.crouchSpeeds = Speeds(loco, LocoStance.Crouch);
                drive.proneSpeeds = Speeds(loco, LocoStance.Prone);
                PrefabUtility.SaveAsPrefabAsset(go, PrefabPath(a));
            }
            finally { Object.DestroyImmediate(go); }
            AssetDatabase.SaveAssets();
            message = $"{a.Name}: {path} + {PrefabPath(a)} ({string.Join(", ", loco.ByStance.Keys)})";
            return true;
        }

        static float[] Speeds(LocomotionSet loco, LocoStance s) =>
            loco.Has(s) ? loco.ByStance[s].Select(c => c.Speed.Value).ToArray() : new float[0];
    }
}
