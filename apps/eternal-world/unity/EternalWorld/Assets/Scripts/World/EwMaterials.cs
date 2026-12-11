using System.Collections.Generic;
using UnityEngine;

namespace EternalWorld.World
{
    /// <summary>툰 재질 캐시. 같은 색은 같은 재질을 써서 드로우콜 배칭이 되게 한다.</summary>
    public static class EwMaterials
    {
        static readonly Dictionary<Color32, Material> Cache = new Dictionary<Color32, Material>();
        static Shader _toon;

        static Shader Toon
        {
            get
            {
                if (_toon == null) _toon = Shader.Find("EW/Toon");
                if (_toon == null) _toon = Shader.Find("Standard");
                return _toon;
            }
        }

        public static Material Get(Color c, Color emission = default)
        {
            var key = (Color32)(c + emission * 0.5f);
            if (Cache.TryGetValue(key, out var m) && m != null) return m;
            m = new Material(Toon) { color = c, name = "toon " + ColorUtility.ToHtmlStringRGB(c) };
            if (emission != default && m.HasProperty("_Emission")) m.SetColor("_Emission", emission);
            Cache[key] = m;
            return m;
        }

        /// <summary>
        /// Blender 에서 가져온 모델의 재질(Standard)을 같은 색의 툰 재질로 바꾼다.
        /// 맞을 때 번쩍임을 주려고 렌더러마다 MaterialPropertyBlock 을 쓴다.
        /// </summary>
        public static void ToonifyModel(GameObject root)
        {
            foreach (var r in root.GetComponentsInChildren<Renderer>())
            {
                var src = r.sharedMaterials;
                var dst = new Material[src.Length];
                for (int i = 0; i < src.Length; i++)
                {
                    var s = src[i];
                    var col = s != null && s.HasProperty("_Color") ? s.color : Color.gray;
                    var em = s != null && s.IsKeywordEnabled("_EMISSION") && s.HasProperty("_EmissionColor") ? s.GetColor("_EmissionColor") : default;
                    dst[i] = Get(col, em);
                }
                r.sharedMaterials = dst;
            }
        }

        static readonly int FlashId = Shader.PropertyToID("_Flash");
        static MaterialPropertyBlock _mpb;

        public static void SetFlash(GameObject root, float v)
        {
            _mpb ??= new MaterialPropertyBlock();
            foreach (var r in root.GetComponentsInChildren<Renderer>())
            {
                r.GetPropertyBlock(_mpb);
                _mpb.SetFloat(FlashId, v);
                r.SetPropertyBlock(_mpb);
            }
        }
    }
}
