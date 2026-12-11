using UnityEngine;

namespace SpecialSoldier.Vfx
{
    /// <summary>Fades (and optionally flickers) an effect light every time its pooled effect is enabled again:
    /// a muzzle or blast light flashes and dies out, a fire light keeps flickering. Visual only.</summary>
    [RequireComponent(typeof(Light))]
    public sealed class VfxLightFade : MonoBehaviour
    {
        public float peak = 6f, duration = 0.3f, flicker = 0f;
        Light _l; float _t;

        void Awake() => _l = GetComponent<Light>();
        void OnEnable() { _t = 0f; if (_l) _l.intensity = peak; }

        void Update()
        {
            if (!_l) return;
            _t += Time.deltaTime;
            float k = duration > 0f ? Mathf.Clamp01(1f - _t / duration) : 1f;
            float f = flicker > 0f ? 1f - flicker * Mathf.PerlinNoise(_t * 9f, 0.37f) : 1f;
            _l.intensity = peak * k * k * f;
        }
    }
}
