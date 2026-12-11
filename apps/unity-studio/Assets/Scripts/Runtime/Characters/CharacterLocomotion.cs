using UnityEngine;

namespace SpecialSoldier.Characters
{
    /// <summary>
    /// Drives a pipeline character's Animator (made by Editor/Pipeline/CharacterAnimatorBuilder) from how fast the object
    /// really moves: "Speed" picks the blend (Idle → Walk → Run), "Stance" 0/1/2 = stand/crouch/prone, and "MotionScale"
    /// speeds the clip up or down so the feet match the ground speed (same maths as Core LocomotionSet.PlaybackRate).
    /// Works with a CharacterController, a Rigidbody, or plain transform movement (position delta).
    /// </summary>
    [RequireComponent(typeof(Animator))]
    public sealed class CharacterLocomotion : MonoBehaviour
    {
        public enum Stance { Stand = 0, Crouch = 1, Prone = 2 }

        [Tooltip("Ground speed (m/s) of the clips in each stance blend, ascending. Written by the Animator builder.")]
        public float[] standSpeeds = { 0f, 1.4f, 4.2f };
        public float[] crouchSpeeds = { 0f, 1.0f };
        public float[] proneSpeeds = { 0f, 0.45f };
        public Stance stance;
        [Tooltip("Seconds to smooth the measured speed (stops one-frame jitter from flickering the blend).")]
        public float speedSmoothing = 0.12f;

        public float MeasuredSpeed { get; private set; }

        static readonly int SpeedId = Animator.StringToHash("Speed");
        static readonly int StanceId = Animator.StringToHash("Stance");
        static readonly int ScaleId = Animator.StringToHash("MotionScale");

        Animator _anim;
        CharacterController _cc;
        Rigidbody _rb;
        Vector3 _last;

        void Awake()
        {
            _anim = GetComponent<Animator>();
            _cc = GetComponentInParent<CharacterController>();
            _rb = GetComponentInParent<Rigidbody>();
            _last = transform.position;
        }

        void Update()
        {
            float dt = Mathf.Max(Time.deltaTime, 1e-4f);
            Vector3 v = _cc ? _cc.velocity : _rb ? _rb.linearVelocity : (transform.position - _last) / dt;
            _last = transform.position;
            v.y = 0f;
            float k = speedSmoothing > 0f ? 1f - Mathf.Exp(-dt / speedSmoothing) : 1f;
            MeasuredSpeed = Mathf.Lerp(MeasuredSpeed, v.magnitude, k);
            _anim.SetFloat(SpeedId, MeasuredSpeed);
            _anim.SetInteger(StanceId, (int)stance);
            _anim.SetFloat(ScaleId, PlaybackRate(SpeedsFor(stance), MeasuredSpeed));
        }

        float[] SpeedsFor(Stance s) => s == Stance.Crouch ? crouchSpeeds : s == Stance.Prone ? proneSpeeds : standSpeeds;

        /// <summary>Clip-rate multiplier for ground speed <paramref name="speed"/> on a 1D blend with these thresholds.</summary>
        public static float PlaybackRate(float[] speeds, float speed)
        {
            if (speeds == null || speeds.Length == 0) return 1f;
            // linear blend between thresholds plays at exactly the ground speed; outside the range the end clip's speed holds
            float authored = Mathf.Clamp(speed, speeds[0], speeds[speeds.Length - 1]);
            if (authored < 0.05f || speed < 0.05f) return 1f;
            return Mathf.Clamp(speed / authored, 0.5f, 1.6f);
        }
    }
}
