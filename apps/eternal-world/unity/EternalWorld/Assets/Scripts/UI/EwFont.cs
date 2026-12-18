using UnityEngine;

namespace EternalWorld.UI
{
    /// <summary>
    /// 한글 글꼴. Resources/Fonts/NotoSansKR (SIL OFL — 재배포 가능) 이 있으면 그것을,
    /// 없으면 Unity 기본 글꼴을 쓴다 (기본 글꼴은 한글이 OS 글꼴로 대체될 수 있음).
    /// 설치: Tools/setup-pc.ps1 이 내려받는다. 맑은 고딕 등 OS 글꼴은 재배포 금지라 넣지 않는다.
    /// </summary>
    public static class EwFont
    {
        static Font _font;

        public static Font Get()
        {
            if (_font != null) return _font;
            _font = Resources.Load<Font>("Fonts/NotoSansKR");
            if (_font == null) _font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            return _font;
        }

        public static bool HasKoreanFont => Resources.Load<Font>("Fonts/NotoSansKR") != null;
    }
}
