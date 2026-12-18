using UnityEngine;
using UnityEngine.VFX;

namespace EternalWorld.Vfx
{
    public enum FxQuality { High, Low }

    /// <summary>
    /// 이펙트 품질 설정. 웹 버전(vfx.ts)과 같은 키 · 같은 값을 쓴다.
    /// VFXManager 의 고정 시간 간격(fixedTimeStep) · 최대 프레임 간격(maxDeltaTime) 도 품질에 맞춰 바꾼다
    /// (Unity 문서: VFXManager.fixedTimeStep / maxDeltaTime — VFX Graph 시뮬레이션에 적용).
    /// </summary>
    public static class EwVfxSettings
    {
        public const string PrefKey = "ew_fx_quality";

        public static FxQuality Quality { get; private set; } = FxQuality.High;
        public static event System.Action<FxQuality> Changed;

        /// <summary>동시에 살아 있을 수 있는 파티클 수 (웹 버전과 같은 값)</summary>
        public static int Budget => Quality == FxQuality.High ? 1200 : 300;
        /// <summary>파티클 수 배율 — 낮음에서는 같은 이펙트를 적게 뿌린다</summary>
        public static float CountScale => Quality == FxQuality.High ? 1f : 0.4f;
        /// <summary>VFX Graph 고정 시뮬레이션 간격 (초)</summary>
        public static float FixedTimeStep => Quality == FxQuality.High ? 1f / 60f : 1f / 30f;
        /// <summary>한 프레임에 진행할 수 있는 최대 시간 (탭 전환 뒤 이펙트가 한꺼번에 튀지 않게)</summary>
        public static float MaxDeltaTime => Quality == FxQuality.High ? 0.05f : 0.1f;
        /// <summary>화면 흔들림 · 번쩍임 허용 여부</summary>
        public static bool AllowShake => Quality == FxQuality.High;

        public static void Load()
        {
            var v = PlayerPrefs.GetString(PrefKey, "");
            Quality = v == "low" ? FxQuality.Low : FxQuality.High;
            Apply();
        }

        public static void Set(FxQuality q)
        {
            Quality = q;
            PlayerPrefs.SetString(PrefKey, q == FxQuality.Low ? "low" : "high");
            PlayerPrefs.Save();
            Apply();
            Changed?.Invoke(q);
        }

        public static void Toggle() => Set(Quality == FxQuality.High ? FxQuality.Low : FxQuality.High);

        static void Apply()
        {
            VFXManager.fixedTimeStep = FixedTimeStep;
            VFXManager.maxDeltaTime = MaxDeltaTime;
        }
    }
}
