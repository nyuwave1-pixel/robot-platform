using System.Collections.Generic;
using System.IO;
using System.Linq;
using SpecialSoldier.Core.Pipeline;
using UnityEditor;
using UnityEngine;

namespace SpecialSoldier.PipelineEditor.Bitpark
{
    /// <summary>BITPARK ▸ Asset Manager: browse the library catalog (search, category, game, platform, approved-only),
    /// see licence, budgets, clips and every blocker, preview image, and import approved assets into this project.</summary>
    public sealed class BitparkAssetManagerWindow : EditorWindow
    {
        AssetLibrary lib;
        string error, search = "", game = "", platform = "";
        int category;            // 0 = all
        bool approvedOnly;
        LibraryAsset selected;
        Vector2 listScroll, detailScroll;
        Texture2D preview;
        string previewFor;
        static readonly string[] Categories = { "All", "CHR", "MON", "NPC", "PET", "WPN", "ARM", "VEH", "BLD", "ENV", "PRP", "ITM", "FX", "ANM", "UI" };

        public static void Open() { var w = GetWindow<BitparkAssetManagerWindow>("BITPARK Assets"); w.minSize = new Vector2(760, 420); w.Reload(); }

        void OnEnable() => Reload();

        void Reload()
        {
            lib = BitparkLibrary.LoadCatalog(out error);
            if (selected != null && lib != null) selected = lib.Find(selected.Id);
        }

        void OnGUI()
        {
            using (new EditorGUILayout.HorizontalScope(EditorStyles.toolbar))
            {
                search = EditorGUILayout.TextField(search, EditorStyles.toolbarSearchField, GUILayout.MinWidth(140));
                category = EditorGUILayout.Popup(category, Categories, EditorStyles.toolbarPopup, GUILayout.Width(60));
                GUILayout.Label("game", GUILayout.Width(36));
                game = EditorGUILayout.TextField(game, GUILayout.Width(110));
                GUILayout.Label("platform", GUILayout.Width(52));
                platform = EditorGUILayout.TextField(platform, GUILayout.Width(60));
                approvedOnly = GUILayout.Toggle(approvedOnly, "approved only", EditorStyles.toolbarButton);
                if (GUILayout.Button("Reload", EditorStyles.toolbarButton)) Reload();
                if (GUILayout.Button("Regenerate catalog", EditorStyles.toolbarButton)) { BitparkLibrary.RunCli("catalog"); Reload(); }
            }
            if (lib == null) { EditorGUILayout.HelpBox(error ?? "no catalog", MessageType.Error); return; }

            var rows = lib.Search(search, category == 0 ? null : Categories[category], game, platform, approvedOnly);
            using (new EditorGUILayout.HorizontalScope())
            {
                using (var s = new EditorGUILayout.ScrollViewScope(listScroll, GUILayout.Width(330)))
                {
                    listScroll = s.scrollPosition;
                    GUILayout.Label($"{rows.Count} of {lib.Assets.Count} · {lib.Assets.Count(a => a.Approved)} approved", EditorStyles.miniLabel);
                    foreach (var a in rows)
                    {
                        var mark = a.Approved ? "✔" : a.Stage == "quarantine" ? "⛔" : a.Blockers.Count == 0 ? "◎" : "·";
                        var style = a == selected ? EditorStyles.boldLabel : EditorStyles.label;
                        if (GUILayout.Button($"{mark} {a.Id}  {a.Name}", style)) { selected = a; GUI.FocusControl(null); }
                    }
                }
                using (var s = new EditorGUILayout.ScrollViewScope(detailScroll))
                {
                    detailScroll = s.scrollPosition;
                    if (selected == null) GUILayout.Label("Select an asset. ✔ approved · ◎ ready for a person to approve · ⛔ quarantined", EditorStyles.wordWrappedMiniLabel);
                    else Details(selected);
                }
            }
        }

        void Details(LibraryAsset a)
        {
            GUILayout.Label($"{a.Id} — {a.Name}", EditorStyles.largeLabel);
            EditorGUILayout.LabelField("Category / profile", $"{a.Category} / {(a.Profile.Length > 0 ? a.Profile : "-")}");
            EditorGUILayout.LabelField("Stage / approval", $"{a.Stage} / {a.Approval}");
            EditorGUILayout.LabelField("Licence", a.License + (a.NeedsCredit ? $" — credit: {a.CreditText}" : ""));
            EditorGUILayout.LabelField("Author / source", $"{a.Author}  {a.SourceUrl}");
            EditorGUILayout.LabelField("Triangles (LODs)", a.Tris < 0 ? "not measured" : $"{a.Tris} ({string.Join("/", a.Lods)})");
            EditorGUILayout.LabelField("Texture max / rig", $"{a.TextureMax} / {a.Rig}");
            EditorGUILayout.LabelField("Size (m)", a.Size.Length == 3 ? $"{a.Size[0]} × {a.Size[1]} × {a.Size[2]}" : "-");
            EditorGUILayout.LabelField("Clips", a.Clips.Count == 0 ? "-" : string.Join(", ", a.Clips));
            EditorGUILayout.LabelField("Games / platforms", $"{string.Join(", ", a.Games)} / {string.Join(", ", a.Platforms)}");

            var blockers = AssetLibrary.ImportBlockers(a);
            if (blockers.Count > 0) EditorGUILayout.HelpBox("Can not be imported yet:\n- " + string.Join("\n- ", blockers), MessageType.Warning);
            else EditorGUILayout.HelpBox("Approved — may be imported and bundled.", MessageType.Info);

            DrawPreview(a);
            using (new EditorGUI.DisabledScope(blockers.Count > 0))
                if (GUILayout.Button("Import into project", GUILayout.Height(26)))
                {
                    var ok = BitparkLibrary.Import(a, out var msg);
                    if (ok) Debug.Log("[BITPARK] " + msg); else EditorUtility.DisplayDialog("BITPARK", msg, "OK");
                }
            if (GUILayout.Button("Show blockers from the CLI")) BitparkLibrary.RunCli("blockers", a.Id);
        }

        void DrawPreview(LibraryAsset a)
        {
            if (previewFor != a.Id)
            {
                previewFor = a.Id;
                if (preview != null) DestroyImmediate(preview);
                preview = null;
                var p = a.Previews.Select(x => Path.GetFullPath(Path.Combine(BitparkLibrary.DataDir, x))).FirstOrDefault(File.Exists);
                if (p != null) { preview = new Texture2D(2, 2); preview.LoadImage(File.ReadAllBytes(p)); }
            }
            if (preview != null) GUILayout.Label(preview, GUILayout.Width(256), GUILayout.Height(256));
            else GUILayout.Label("no preview image", EditorStyles.miniLabel);
        }

        void OnDisable() { if (preview != null) DestroyImmediate(preview); }
    }

    /// <summary>BITPARK ▸ Import 3D Model: registers a downloaded / generated model in the library through the CLI
    /// (licence gate first) and runs the Blender pipeline on it. Nothing enters the Unity project from here — import
    /// happens from the Asset Manager after a person approves the asset.</summary>
    public sealed class BitparkImportWindow : EditorWindow
    {
        string file = "", assetName = "", license = "CC0-1.0", url = "", author = "", evidence = "", credit = "", games = "", profile = "prop";
        int category = 9, kind;
        static readonly string[] Categories = { "CHR", "MON", "NPC", "PET", "WPN", "ARM", "VEH", "BLD", "ENV", "PRP", "ITM", "FX", "UI" };
        static readonly string[] Kinds = { "download", "in-house", "generated-tripo", "procedural" };
        static readonly string[] Origins = { "free-library", "commissioned", "tripo", "procedural" };   // tools/asset3d registry origins
        static readonly string[] Profiles = { "prop", "mmorpg", "fps", "casual", "idle" };

        public static void Open() { var w = GetWindow<BitparkImportWindow>(true, "BITPARK Import 3D Model"); w.minSize = new Vector2(460, 380); }

        void OnGUI()
        {
            using (new EditorGUILayout.HorizontalScope())
            {
                file = EditorGUILayout.TextField("File (.glb .gltf .fbx .obj .blend)", file);
                if (GUILayout.Button("…", GUILayout.Width(28))) file = EditorUtility.OpenFilePanel("Model", "", "glb,gltf,fbx,obj,blend");
            }
            assetName = EditorGUILayout.TextField("Name", assetName);
            category = EditorGUILayout.Popup("Category", category, Categories);
            profile = Profiles[Mathf.Max(0, EditorGUILayout.Popup("Profile", System.Array.IndexOf(Profiles, profile), Profiles))];
            kind = EditorGUILayout.Popup("Source kind", kind, Kinds);
            license = EditorGUILayout.TextField("Licence (SPDX)", license);
            url = EditorGUILayout.TextField("Source page URL", url);
            author = EditorGUILayout.TextField("Author", author);
            evidence = EditorGUILayout.TextField("Licence evidence URL", evidence);
            credit = EditorGUILayout.TextField("Credit text (CC-BY)", credit);
            games = EditorGUILayout.TextField("Games (comma)", games);
            EditorGUILayout.HelpBox("Unknown, non-commercial, no-derivatives and Tripo free-plan licences go to quarantine and can not be processed.", MessageType.None);
            using (new EditorGUI.DisabledScope(!File.Exists(file) || assetName.Length == 0))
                if (GUILayout.Button("Register in library + process with Blender", GUILayout.Height(28)))
                {
                    var args = new List<string> { "add", file, "--name", assetName, "--category", Categories[category], "--license", license,
                        "--origin", Origins[kind], "--profile", profile };
                    void Opt(string k, string v) { if (!string.IsNullOrWhiteSpace(v)) { args.Add(k); args.Add(v); } }
                    Opt("--page-url", url); Opt("--author", author); Opt("--verified-from", evidence); Opt("--credit", credit); Opt("--games", games);
                    if (kind == 0 && System.Uri.TryCreate(url, System.UriKind.Absolute, out var page)) Opt("--site", page.Host);
                    if (BitparkLibrary.RunCli(args.ToArray()) == 0)
                        EditorUtility.DisplayDialog("BITPARK", "Registered. See the console for its id and licence verdict, then run\nnode tools/asset3d/cli.mjs process <id>\n(Blender must be installed) and approve it with a person's name.", "OK");
                }
        }
    }
}
