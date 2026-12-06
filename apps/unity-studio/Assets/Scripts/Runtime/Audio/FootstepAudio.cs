using SpecialSoldier.Core.Audio;
using SpecialSoldier.Core.Vfx;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace SpecialSoldier.Audio
{
    /// <summary>
    /// Surface-aware footsteps for the player (recorded Kenney CC0 steps: concrete, grass, snow, wood).
    /// Rules — stride, gait volume, no clip twice in a row, landing — live in <see cref="Footsteps"/> (Core, tested by dotnet).
    /// Attaches itself to the object tagged "Player" when a scene loads, so scenes need no edit. While it is active,
    /// SliceFx.Step skips its single gravel clip (the step count and the AI noise from PlayerMotor are unchanged).
    /// </summary>
    [RequireComponent(typeof(CharacterController))]
    public sealed class FootstepAudio : MonoBehaviour
    {
        public static bool Active { get; private set; }
        public static int Played { get; private set; }
        public static string LastClip { get; private set; } = "";

        [Range(0f, 1f)] public float volume = 0.55f;
        public float sprintThreshold = 5.35f;   // between PlayerMotor walk 4.2 and sprint 6.5 m/s
        public float crouchHeight = 1.4f;       // CharacterController height below this = crouched

        CharacterController _cc;
        AudioSource _src;
        Footsteps _rules;
        bool _wasGrounded = true;
        float _fallSpeed;
        Vector3 _lastPos;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Install()
        {
            SceneManager.sceneLoaded -= OnScene;
            SceneManager.sceneLoaded += OnScene;
            Attach();
        }

        static void OnScene(Scene s, LoadSceneMode m) => Attach();

        static void Attach()
        {
            GameObject player;
            try { player = GameObject.FindWithTag("Player"); }
            catch (UnityException) { return; }   // the tag is not defined in this project setup
            if (player && player.GetComponent<CharacterController>() && !player.GetComponent<FootstepAudio>())
                player.AddComponent<FootstepAudio>();
        }

        void Awake()
        {
            _cc = GetComponent<CharacterController>();
            _rules = new Footsteps(Random.Range(1, int.MaxValue));
            _src = gameObject.AddComponent<AudioSource>();
            _src.playOnAwake = false;
            _src.spatialBlend = 0f;   // the player's own feet: 2D
            _lastPos = transform.position;
        }

        void OnEnable() => Active = true;
        void OnDisable() => Active = false;

        void Update()
        {
            float dt = Time.deltaTime;
            if (dt <= 0f) return;
            var p = transform.position;
            var d = p - _lastPos;
            _lastPos = p;
            float speed = new Vector2(d.x, d.z).magnitude / dt;
            bool grounded = _cc.isGrounded;
            var surface = SurfaceBelow();
            if (!grounded) _fallSpeed = Mathf.Max(_fallSpeed, -d.y / dt);
            else if (!_wasGrounded)
            {
                var land = _rules.Land(_fallSpeed, surface);
                if (land.HasValue) PlayStep(land.Value);
                _fallSpeed = 0f;
            }
            _wasGrounded = grounded;
            var gait = _cc.height < crouchHeight ? StepGait.Crouch : speed > sprintThreshold ? StepGait.Sprint : StepGait.Walk;
            if (_rules.Tick(dt, speed, grounded, gait, surface, out var step)) PlayStep(step);
        }

        Surface SurfaceBelow()
        {
            var origin = transform.position + Vector3.up * 0.3f;
            if (!Physics.Raycast(origin, Vector3.down, out var hit, 1.2f, ~0, QueryTriggerInteraction.Ignore)) return Surface.Concrete;
            var mat = hit.collider.sharedMaterial;
            if (mat) return Surfaces.FromName(mat.name);
            return Surfaces.FromName(hit.collider is TerrainCollider ? "Ground" : hit.collider.name);
        }

        void PlayStep(FootstepEvent e)
        {
            var clip = Resources.Load<AudioClip>(e.ResourcePath);
            if (!clip) return;
            _src.pitch = e.Pitch;
            _src.PlayOneShot(clip, e.Volume * volume);
            Played++;
            LastClip = e.ResourcePath;
        }
    }
}
