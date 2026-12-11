using System;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.UI;

namespace EternalWorld.UI
{
    /// <summary>코드로 uGUI 를 만드는 작은 도우미 (프리팹 없이 씬 하나로 동작하도록)</summary>
    public static class Ui
    {
        public static readonly Color Bg = new Color(0.06f, 0.07f, 0.11f, 0.92f);
        public static readonly Color Panel = new Color(0.11f, 0.12f, 0.18f, 0.94f);
        public static readonly Color Line = new Color(1f, 1f, 1f, 0.08f);
        public static readonly Color Accent = new Color(0.98f, 0.76f, 0.3f);
        public static readonly Color Muted = new Color(0.68f, 0.7f, 0.78f);
        public static readonly Color Button = new Color(0.2f, 0.22f, 0.32f);

        public static RectTransform Rect(Transform parent, string name)
        {
            var go = new GameObject(name, typeof(RectTransform));
            var rt = (RectTransform)go.transform;
            rt.SetParent(parent, false);
            return rt;
        }

        public static RectTransform Fill(RectTransform rt, float l = 0, float b = 0, float r = 0, float t = 0)
        {
            rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.one;
            rt.offsetMin = new Vector2(l, b); rt.offsetMax = new Vector2(-r, -t);
            return rt;
        }

        public static RectTransform Anchor(RectTransform rt, Vector2 min, Vector2 max, Vector2 pivot, Vector2 pos, Vector2 size)
        {
            rt.anchorMin = min; rt.anchorMax = max; rt.pivot = pivot;
            rt.anchoredPosition = pos; rt.sizeDelta = size;
            return rt;
        }

        public static Image Box(Transform parent, string name, Color color, bool raycast = true)
        {
            var rt = Rect(parent, name);
            var img = rt.gameObject.AddComponent<Image>();
            img.color = color;
            img.raycastTarget = raycast;
            return img;
        }

        public static Text Label(Transform parent, string text, int size, Color color, TextAnchor align = TextAnchor.MiddleLeft, FontStyle style = FontStyle.Normal)
        {
            var rt = Rect(parent, "Text");
            var t = rt.gameObject.AddComponent<Text>();
            t.font = EwFont.Get();
            t.text = text;
            t.fontSize = size;
            t.color = color;
            t.alignment = align;
            t.fontStyle = style;
            t.raycastTarget = false;
            t.horizontalOverflow = HorizontalWrapMode.Wrap;
            t.verticalOverflow = VerticalWrapMode.Overflow;
            return t;
        }

        public static Button Btn(Transform parent, string text, UnityAction onClick, Color? color = null, int size = 20, string testId = null)
        {
            var img = Box(parent, testId ?? ("Button " + text), color ?? Button);
            var b = img.gameObject.AddComponent<Button>();
            var cb = b.colors;
            cb.highlightedColor = new Color(1.15f, 1.15f, 1.15f);
            cb.pressedColor = new Color(0.8f, 0.8f, 0.8f);
            cb.disabledColor = new Color(0.5f, 0.5f, 0.5f, 0.6f);
            b.colors = cb;
            if (onClick != null) b.onClick.AddListener(onClick);
            var t = Label(img.transform, text, size, Color.white, TextAnchor.MiddleCenter, FontStyle.Bold);
            Fill(t.rectTransform, 8, 4, 8, 4);
            return b;
        }

        public static void SetText(Button b, string text) => b.GetComponentInChildren<Text>().text = text;

        public static InputField Input(Transform parent, string placeholder, int size = 22)
        {
            var img = Box(parent, "Input", new Color(0.05f, 0.06f, 0.09f, 1f));
            var f = img.gameObject.AddComponent<InputField>();
            var ph = Label(img.transform, placeholder, size, new Color(1, 1, 1, 0.35f));
            Fill(ph.rectTransform, 14, 4, 14, 4);
            ph.fontStyle = FontStyle.Italic;
            var t = Label(img.transform, "", size, Color.white);
            Fill(t.rectTransform, 14, 4, 14, 4);
            t.supportRichText = false;
            f.textComponent = t;
            f.placeholder = ph;
            f.lineType = InputField.LineType.SingleLine;
            return f;
        }

        public static T Layout<T>(GameObject go, float spacing, RectOffset pad = null, TextAnchor align = TextAnchor.UpperLeft) where T : HorizontalOrVerticalLayoutGroup
        {
            var l = go.AddComponent<T>();
            l.spacing = spacing;
            l.padding = pad ?? new RectOffset(0, 0, 0, 0);
            l.childAlignment = align;
            l.childControlWidth = true; l.childControlHeight = true;
            l.childForceExpandWidth = typeof(T) == typeof(VerticalLayoutGroup);
            l.childForceExpandHeight = false;
            return l;
        }

        public static LayoutElement Size(Component c, float w = -1, float h = -1, float flexW = -1)
        {
            if (!c.TryGetComponent<LayoutElement>(out var le)) le = c.gameObject.AddComponent<LayoutElement>();
            if (w >= 0) le.preferredWidth = w;
            if (h >= 0) { le.preferredHeight = h; le.minHeight = h; }
            if (flexW >= 0) le.flexibleWidth = flexW;
            return le;
        }

        public static void Clear(Transform t)
        {
            for (int i = t.childCount - 1; i >= 0; i--) UnityEngine.Object.Destroy(t.GetChild(i).gameObject);
        }

        public static string Duration(float sec)
        {
            var s = Math.Max(0, (int)sec);
            if (s >= 3600) return $"{s / 3600}시간 {s % 3600 / 60}분";
            if (s >= 60) return $"{s / 60}분 {s % 60}초";
            return $"{s}초";
        }

        public static string Num(long n) => n.ToString("N0");
    }
}
