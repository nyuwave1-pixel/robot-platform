using SpecialSoldier.Core;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.SceneManagement;
using UnityEngine.UIElements;

namespace SpecialSoldier
{
    /// <summary>Esc opens a pause menu (UI Toolkit) that stops the game (timeScale 0, audio paused) and edits the saved options:
    /// field of view, mouse sensitivity, invert Y, master volume, music, difficulty (applies on restart), weather and graphics (both immediate).
    /// Same options and ranges as the web game's settings screen (Core.GameSettings); stored by SettingsStore.</summary>
    [RequireComponent(typeof(UIDocument))]
    public sealed class PauseMenu : MonoBehaviour
    {
        public static PauseMenu Instance { get; private set; }
        public static bool IsOpen => Instance && Instance._open;
        public StyleSheet style;

        bool _open;
        VisualElement _panel;
        Slider _fov, _sens, _vol, _music;
        Toggle _invert;
        Label _fovV, _sensV, _volV, _musicV, _diffNote, _mission;
        readonly System.Collections.Generic.List<(Button b, string id)> _diffButtons = new System.Collections.Generic.List<(Button, string)>();
        readonly System.Collections.Generic.List<(Button b, string id)> _skyButtons = new System.Collections.Generic.List<(Button, string)>();
        readonly System.Collections.Generic.List<(Button b, string id)> _fxButtons = new System.Collections.Generic.List<(Button, string)>();
        readonly System.Collections.Generic.List<(Button b, string id)> _gfxButtons = new System.Collections.Generic.List<(Button, string)>();
        Button _dynRes;
        Label _gfxNote;
        string _diffAtStart;

        void Awake() { Instance = this; _diffAtStart = GameDirector.CurrentDifficulty.Id; }
        void OnDestroy() { if (PortalShop.Exists) PortalShop.I.Changed -= RefreshShop; if (Instance == this) { Instance = null; Time.timeScale = 1f; AudioListener.pause = false; } }

        void OnEnable()
        {
            var root = GetComponent<UIDocument>().rootVisualElement;
            if (root == null) return;
            root.Clear();
            if (style) root.styleSheets.Add(style);
            Build(root);
            _panel.style.display = DisplayStyle.None;
        }

        void Build(VisualElement root)
        {
            _panel = new VisualElement(); _panel.AddToClassList("pause-backdrop"); root.Add(_panel);
            var card = new VisualElement(); card.AddToClassList("pause-card"); _panel.Add(card);
            Text(card, "PAUSED", "pause-title");
            _mission = Text(card, "", "pause-sub");

            var row = new VisualElement(); row.AddToClassList("pause-row"); card.Add(row);
            var left = Column(row, "CONTROLS");
            _fov = SliderRow(left, "FIELD OF VIEW", GameSettings.FovMin, GameSettings.FovMax, out _fovV, v => SettingsStore.Edit(s => s.Fov = v));
            _sens = SliderRow(left, "MOUSE SENSITIVITY", GameSettings.SensMin, GameSettings.SensMax, out _sensV, v => SettingsStore.Edit(s => s.Sensitivity = v));
            _invert = new Toggle("INVERT Y"); _invert.AddToClassList("pause-toggle"); left.Add(_invert);
            _invert.RegisterValueChangedCallback(e => SettingsStore.Edit(s => s.InvertY = e.newValue));
            Text(left, "AUDIO", "pause-head");
            _vol = SliderRow(left, "MASTER VOLUME", 0f, 1f, out _volV, v => SettingsStore.Edit(s => s.Volume = v));
            _music = SliderRow(left, "MUSIC", 0f, 1f, out _musicV, v => SettingsStore.Edit(s => s.Music = v));

            var right = Column(row, "DIFFICULTY");
            var diffRow = new VisualElement(); diffRow.AddToClassList("pause-buttons"); right.Add(diffRow);
            foreach (var d in Difficulty.All)
            {
                var id = d.Id; var b = new Button(() => { SettingsStore.Edit(s => s.DifficultyId = id); Refresh(); }) { text = d.Label };
                b.AddToClassList("pause-choice"); diffRow.Add(b); _diffButtons.Add((b, id));
            }
            _diffNote = Text(right, "", "pause-note");
            Text(right, "WEATHER", "pause-head");
            var skyRow = new VisualElement(); skyRow.AddToClassList("pause-buttons"); right.Add(skyRow);
            foreach (var p in SkyPresets.Outdoor)
            {
                var id = p.Id; var b = new Button(() => { SettingsStore.Edit(s => s.SkyId = id); Refresh(); }) { text = id.ToUpper() };
                b.AddToClassList("pause-choice"); skyRow.Add(b); _skyButtons.Add((b, id));
            }
            // effects quality: particle counts and effect caps (Core/Vfx VfxBudget); applies to the next effect, no restart
            Text(right, "EFFECTS QUALITY", "pause-head");
            var fxRow = new VisualElement(); fxRow.AddToClassList("pause-buttons"); right.Add(fxRow);
            foreach (SpecialSoldier.Core.Vfx.VfxQuality q in System.Enum.GetValues(typeof(SpecialSoldier.Core.Vfx.VfxQuality)))
            {
                var id = q.ToString().ToLowerInvariant(); var b = new Button(() => { SettingsStore.Edit(s => s.EffectsId = id); Refresh(); }) { text = id.ToUpper() };
                b.AddToClassList("pause-choice"); fxRow.Add(b); _fxButtons.Add((b, id));
            }
            // graphics tier + dynamic resolution (roadmap 9, Core.Rendering.GraphicsQuality, applied at once by GraphicsDirector)
            Text(right, "GRAPHICS", "pause-head");
            var gfxRow = new VisualElement(); gfxRow.AddToClassList("pause-buttons"); right.Add(gfxRow);
            foreach (var gid in Core.Rendering.GraphicsQuality.Ids)
            {
                var id = gid; var b = new Button(() => { SettingsStore.Edit(s => s.GraphicsId = id); Refresh(); }) { text = id.ToUpper() };
                b.AddToClassList("pause-choice"); gfxRow.Add(b); _gfxButtons.Add((b, id));
            }
            _dynRes = new Button(() => { SettingsStore.Edit(s => s.DynamicResolution = !s.DynamicResolution); Refresh(); });
            _dynRes.AddToClassList("pause-choice"); gfxRow.Add(_dynRes);
            _gfxNote = Text(right, "", "pause-note");

            var actions = new VisualElement(); actions.AddToClassList("pause-actions"); card.Add(actions);
            var resume = new Button(() => Close()) { text = "RESUME  [Esc]" }; resume.AddToClassList("pause-primary"); actions.Add(resume);
            var restart = new Button(Restart) { text = "RESTART MISSION" }; restart.AddToClassList("pause-secondary"); actions.Add(restart);
            // one game, two editions: back to the Three.js campaign (docs/game-dev/EDITIONS_ROADMAP.md)
            var classic = new Button(PortalBridge.GoToClassicEdition) { text = "CLASSIC EDITION  (full campaign)" }; classic.AddToClassList("pause-secondary"); actions.Add(classic);
            // campaign: every mission of this edition, locked until the one before it is cleared (web campaign screen)
            Text(card, "CAMPAIGN", "pause-head");
            var missions = new VisualElement(); missions.AddToClassList("pause-buttons"); card.Add(missions);
            for (int i = 0; i < Campaign.All.Length; i++)
            {
                var m = Campaign.All[i]; string scene = SceneRouter.SceneFor(m.Id);
                var b = new Button(() => { Time.timeScale = 1f; UnityEngine.SceneManagement.SceneManager.LoadScene(scene); });
                b.AddToClassList("pause-choice"); missions.Add(b); _missionButtons.Add((b, i, scene));
            }
            // PP SHOP (Runtime/PortalShop): the portal sells and charges; this lists, asks and applies
            Text(card, "PP SHOP — BIT PARK POINTS", "pause-head");
            _shopNote = Text(card, "", "pause-note");
            _shopRow = new VisualElement(); _shopRow.AddToClassList("pause-buttons"); card.Add(_shopRow);
            PortalShop.I.Changed += RefreshShop;
            Text(card, "WASD move · Shift sprint · C crouch · Space jump · LMB fire · RMB aim · R reload · V mode · 1–3 weapon · G grenade · E interact · K weather · N night vision · T thermal · L light · H med kit · B drone · X/F select/use", "pause-keys");
        }

        readonly System.Collections.Generic.List<(Button b, int i, string scene)> _missionButtons = new System.Collections.Generic.List<(Button, int, string)>();
        Label _shopNote; VisualElement _shopRow; string _shopMsg; bool _supplyUsed;

        /// <summary>Mission buttons: earned by progress or the MISSION SELECT unlock (Core.Shop.MissionOpen).</summary>
        void RefreshMissions()
        {
            foreach (var (b, i, scene) in _missionButtons)
            {
                var m = Campaign.All[i]; var best = ProgressStore.Current.Best(i);
                bool open = Shop.MissionOpen(i, ProgressStore.Current.Progress, PortalShop.I.Fx) && Application.CanStreamedLevelBeLoaded(scene);
                b.text = $"{m.Code.Replace("MISSION ", "M")} {m.Name}" + (best != null ? $"  [{best.Grade}]" : open ? "" : "  — LOCKED");
                b.SetEnabled(open);
            }
        }

        void RefreshShop()
        {
            if (_shopRow == null) return;
            var shop = PortalShop.I; _shopRow.Clear();
            bool canBuy = PortalShop.Embedded && shop.Live;
            _shopNote.text = !PortalShop.Embedded ? "Open SPECIAL SOLDIER on BIT PARK and sign in to buy items with PP. Items bought there apply here too."
                : (shop.WalletPP.HasValue ? $"WALLET {shop.WalletPP} PP" : "WALLET —") + (shop.Status != null ? "   ·   " + shop.Status : "") + (_shopMsg != null ? "   ·   " + _shopMsg : "");
            foreach (var it in Shop.Items)
            {
                int n = shop.Own.Count(it.Id); bool owned = shop.Own.Has(it.Id);
                string state = it.Kind == ShopKind.Consumable ? $"{n} LEFT · {it.Price} PP" : owned ? "OWNED" : $"{it.Price} PP";
                var id = it.Id;
                var b = new Button(() => shop.Buy(id, msg => { _shopMsg = msg; RefreshShop(); })) { text = $"{it.Name}  [{state}]", tooltip = it.About };
                b.AddToClassList("pause-choice"); b.SetEnabled(canBuy && (it.Kind == ShopKind.Consumable || !owned)); _shopRow.Add(b);
            }
            // supply drop: once per mission, while playing
            var dir = GameDirector.Instance; int supply = shop.Own.Count(Shop.Supply);
            if (supply > 0 && dir && dir.State == GameDirector.Outcome.Playing && !_supplyUsed)
            {
                var use = new Button(UseSupply) { text = $"USE SUPPLY DROP NOW  (+{Shop.SupplyMedkits} MED KITS, +{Shop.SupplyGrenades} GRENADES · {supply} LEFT)" };
                use.AddToClassList("pause-primary"); _shopRow.Add(use);
            }
            RefreshMissions();
        }

        void UseSupply()
        {
            var dir = GameDirector.Instance; if (!dir || _supplyUsed) return;
            _supplyUsed = true;
            PortalShop.I.Use(Shop.Supply, $"supply:{(dir.Mission != null ? dir.Mission.Code : "slice")}:{System.DateTime.UtcNow.Ticks}", (ok, why) =>
            {
                if (!ok) { _supplyUsed = false; _shopMsg = why; RefreshShop(); return; }
                var p = dir.player;
                var gear = p ? p.GetComponentInChildren<GearController>() : null; if (gear) gear.AddMedkits(Shop.SupplyMedkits);
                var nades = p ? p.GetComponentInChildren<GrenadeThrower>() : null; if (nades) nades.grenades += Shop.SupplyGrenades;
                _shopMsg = $"SUPPLY DROP: +{Shop.SupplyMedkits} MED KITS · +{Shop.SupplyGrenades} GRENADES"; RefreshShop();
            });
        }

        static Label Text(VisualElement parent, string text, string cls) { var l = new Label(text); l.AddToClassList(cls); parent.Add(l); return l; }
        static VisualElement Column(VisualElement parent, string head) { var c = new VisualElement(); c.AddToClassList("pause-col"); parent.Add(c); Text(c, head, "pause-head"); return c; }

        Slider SliderRow(VisualElement parent, string label, float min, float max, out Label value, System.Action<float> set)
        {
            var line = new VisualElement(); line.AddToClassList("pause-line"); parent.Add(line);
            Text(line, label, "pause-label");
            var s = new Slider(min, max); s.AddToClassList("pause-slider"); line.Add(s);
            var v = Text(line, "", "pause-value"); value = v;
            s.RegisterValueChangedCallback(e => { set(e.newValue); Refresh(); });
            return s;
        }

        bool _wasCaptured;

        void Update()
        {
            var dir = GameDirector.Instance;
            bool playing = !dir || dir.State == GameDirector.Outcome.Playing;
            // WebGL: the browser eats the first Esc to release the pointer lock, so losing the lock mid-game also pauses
            bool captured = GameDirector.CursorCaptured;
            if (_wasCaptured && !captured && !_open && playing) Open();
            _wasCaptured = captured;

            var kb = Keyboard.current;
            if (kb == null || !kb.escapeKey.wasPressedThisFrame || BriefingScreen.IsOpen) return;
            if (_open) Close();
            else if (playing) Open();
            _wasCaptured = GameDirector.CursorCaptured;
        }

        public void Open()
        {
            if (_panel == null) return;
            _open = true; _panel.style.display = DisplayStyle.Flex;
            Time.timeScale = 0f; AudioListener.pause = true;
            UnityEngine.Cursor.lockState = CursorLockMode.None; UnityEngine.Cursor.visible = true;
            Refresh();
        }

        public void Close(bool relock = true)
        {
            if (_panel == null) return;
            _open = false; _panel.style.display = DisplayStyle.None;
            Time.timeScale = 1f; AudioListener.pause = false;
            if (relock) { UnityEngine.Cursor.lockState = CursorLockMode.Locked; UnityEngine.Cursor.visible = false; }   // Resume is a click, so WebGL allows the lock
        }

        void Restart()
        {
            Close(false);
            SceneManager.LoadScene(SceneManager.GetActiveScene().buildIndex);
        }

        /// <summary>Shows the saved values (already snapped to the web slider steps) and highlights the chosen buttons.</summary>
        void Refresh()
        {
            var s = SettingsStore.Current;
            _fov.SetValueWithoutNotify(s.Fov); _fovV.text = $"{s.Fov:0}°";
            _sens.SetValueWithoutNotify(s.Sensitivity); _sensV.text = $"{s.Sensitivity:0.00}";
            _invert.SetValueWithoutNotify(s.InvertY);
            _vol.SetValueWithoutNotify(s.Volume); _volV.text = $"{s.Volume * 100:0}%";
            _music.SetValueWithoutNotify(s.Music); _musicV.text = $"{s.Music * 100:0}%";
            foreach (var (b, id) in _diffButtons) b.EnableInClassList("pause-on", id == s.DifficultyId);
            var sky = SkyDirector.Instance;
            foreach (var (b, id) in _skyButtons) b.EnableInClassList("pause-on", sky != null ? id == sky.Target.Id : id == s.SkyId);
            foreach (var (b, id) in _fxButtons) b.EnableInClassList("pause-on", id == s.EffectsId);
            foreach (var (b, id) in _gfxButtons) b.EnableInClassList("pause-on", id == s.GraphicsId);
            _dynRes.text = s.DynamicResolution ? "DYNAMIC RES ON" : "DYNAMIC RES OFF";
            _dynRes.EnableInClassList("pause-on", s.DynamicResolution);
            var gd = Rendering.GraphicsDirector.I;
            _gfxNote.text = gd && gd.Governor != null ? $"Running {gd.Preset.Id.ToUpper()} · render scale {gd.Governor.Scale * 100:0}%" : "";
            _diffNote.text = s.DifficultyId != _diffAtStart ? $"{Difficulty.FromId(s.DifficultyId).Label} applies when you restart the mission" : $"Playing on {GameDirector.CurrentDifficulty.Label}";
            var m = GameDirector.Instance ? GameDirector.Instance.Mission : null;
            _mission.text = m != null ? $"{m.Code} · {m.Name} · {HudMath.Clock(m.Stats.Time)}" : "";
            RefreshShop();
        }
    }
}
