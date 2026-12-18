using System.Collections.Generic;
using UnityEngine;

namespace EternalWorld.Vfx
{
    /// <summary>
    /// 이펙트 텍스처를 코드로 만든다 (외부 이미지 · 라이선스 확인이 필요한 소스 없음).
    /// 웹 버전 makeFxTextures 와 같은 종류: dot, glow, ring, spark, flare, shard, smoke.
    /// </summary>
    public static class EwFxTextures
    {
        static readonly Dictionary<string, Texture2D> Cache = new Dictionary<string, Texture2D>();

        public static Texture2D Get(string name)
        {
            if (Cache.TryGetValue(name, out var t) && t != null) return t;
            t = Make(name);
            t.name = "fx_" + name;
            Cache[name] = t;
            return t;
        }

        static Texture2D Make(string name)
        {
            switch (name)
            {
                case "dot": return Radial(32, r => Mathf.Pow(Mathf.Clamp01(1 - r), 1.5f));
                case "glow": return Radial(64, r => Mathf.Pow(Mathf.Clamp01(1 - r), 3f));
                case "ring": return Radial(64, r => Mathf.Clamp01(1 - Mathf.Abs(r - 0.82f) / 0.12f));
                case "spark": return Paint(64, 16, (u, v) => Mathf.Clamp01(1 - Mathf.Abs(v) * 1.6f) * Mathf.Clamp01(1 - Mathf.Abs(u)) );
                case "flare": return Paint(64, 64, (u, v) =>
                {
                    float r = Mathf.Sqrt(u * u + v * v);
                    float cross = Mathf.Max(Mathf.Clamp01(1 - Mathf.Abs(u) * 14) * (1 - Mathf.Abs(v)), Mathf.Clamp01(1 - Mathf.Abs(v) * 14) * (1 - Mathf.Abs(u)));
                    return Mathf.Clamp01(Mathf.Pow(Mathf.Clamp01(1 - r), 4) + cross);
                });
                case "shard": return Paint(32, 32, (u, v) => Mathf.Abs(u) * 0.55f + Mathf.Abs(v) < 0.95f ? 1f - Mathf.Abs(v) * 0.4f : 0f);
                case "smoke":
                    return Paint(64, 64, (u, v) =>
                    {
                        float r = Mathf.Sqrt(u * u + v * v);
                        float n = Mathf.PerlinNoise(u * 3 + 7.3f, v * 3 + 1.9f);
                        return Mathf.Clamp01((1 - r) * 1.4f - 0.2f) * (0.55f + 0.45f * n);
                    });
                default: return Radial(16, r => 1 - r);
            }
        }

        static Texture2D Radial(int size, System.Func<float, float> alpha) =>
            Paint(size, size, (u, v) => alpha(Mathf.Sqrt(u * u + v * v)));

        /// <summary>u, v 는 -1..1. 흰색에 알파만 그린다 (색은 파티클 색으로 입힌다)</summary>
        static Texture2D Paint(int w, int h, System.Func<float, float, float> alpha)
        {
            var tex = new Texture2D(w, h, TextureFormat.RGBA32, false) { wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Bilinear };
            var px = new Color32[w * h];
            for (int y = 0; y < h; y++)
                for (int x = 0; x < w; x++)
                {
                    float u = (x + 0.5f) / w * 2 - 1, v = (y + 0.5f) / h * 2 - 1;
                    px[y * w + x] = new Color32(255, 255, 255, (byte)(Mathf.Clamp01(alpha(u, v)) * 255));
                }
            tex.SetPixels32(px);
            tex.Apply(false, true);
            return tex;
        }
    }
}
