using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace SpecialSoldier.Core.Net
{
    /// <summary>A JSON object that keeps its keys in insertion order (so built messages come out in the same order as the
    /// web client's object literals) with lenient typed getters: a missing key or a value of the wrong type gives the default.</summary>
    public sealed class JsonObject : IEnumerable<KeyValuePair<string, object>>
    {
        readonly List<string> keys = new List<string>();
        readonly Dictionary<string, object> map = new Dictionary<string, object>(StringComparer.Ordinal);

        public int Count => keys.Count;
        public IReadOnlyList<string> Keys => keys;
        public bool Has(string key) => map.ContainsKey(key);

        /// <summary>Set (or replace, keeping the original position) a value. Returns this for chaining.</summary>
        public JsonObject Set(string key, object value) { if (!map.ContainsKey(key)) keys.Add(key); map[key] = value; return this; }
        /// <summary>Like Set, but skips null values (JS: an undefined property is left out by JSON.stringify).</summary>
        public JsonObject SetIf(string key, object value) => value == null ? this : Set(key, value);
        public void Add(string key, object value) => Set(key, value); // collection-initialiser support

        public object this[string key] { get => map.TryGetValue(key, out var v) ? v : null; set => Set(key, value); }

        public string Str(string key, string def = null) => map.TryGetValue(key, out var v) && v is string s ? s : def;
        public double Num(string key, double def = 0) => map.TryGetValue(key, out var v) && v is double d ? d : def;
        public double? NumOrNull(string key) => map.TryGetValue(key, out var v) && v is double d ? d : (double?)null;
        public int Int(string key, int def = 0) => map.TryGetValue(key, out var v) && v is double d && !double.IsNaN(d) ? (int)Math.Round(d) : def;
        /// <summary>JS truthiness for the protocol's flags: true, a non-zero number or a non-empty string.</summary>
        public bool Bool(string key, bool def = false) => map.TryGetValue(key, out var v) ? Truthy(v) : def;
        public JsonObject Obj(string key) => map.TryGetValue(key, out var v) ? v as JsonObject : null;
        public List<object> Arr(string key) => map.TryGetValue(key, out var v) ? v as List<object> : null;

        internal static bool Truthy(object v) => v switch
        {
            bool b => b,
            double d => d != 0 && !double.IsNaN(d),
            string s => s.Length > 0,
            null => false,
            _ => true, // objects and arrays are truthy in JS
        };

        public IEnumerator<KeyValuePair<string, object>> GetEnumerator() { foreach (var k in keys) yield return new KeyValuePair<string, object>(k, map[k]); }
        IEnumerator IEnumerable.GetEnumerator() => GetEnumerator();
        public override string ToString() => MiniJson.Serialize(this);
    }

    /// <summary>Small JSON reader/writer for the multiplayer protocol (no external packages: Core is engine-free).
    /// Reads objects (→ <see cref="JsonObject"/>), arrays (→ List&lt;object&gt;), strings, numbers (always double), true/false, null.
    /// Writes numbers the way JavaScript's JSON.stringify does (shortest round-trip, -0 → 0, NaN/±Infinity → null), so a message
    /// built here is byte-identical to the web client's. Invariant culture everywhere.</summary>
    public static class MiniJson
    {
        public const int MaxDepth = 64;

        // ------------------------------------------------------------------ reading
        /// <summary>Parse JSON text. Throws <see cref="FormatException"/> on malformed input.</summary>
        public static object Parse(string json)
        {
            if (json == null) throw new FormatException("null JSON text");
            var r = new Reader(json); r.Ws(); var v = r.Value(0); r.Ws();
            if (r.Pos != json.Length) throw r.Error("trailing characters");
            return v;
        }

        /// <summary>Parse without throwing. False (and value null) on malformed input.</summary>
        public static bool TryParse(string json, out object value)
        {
            try { value = Parse(json); return true; }
            catch (FormatException) { value = null; return false; }
        }

        sealed class Reader
        {
            readonly string s; public int Pos;
            public Reader(string s) { this.s = s; }
            public FormatException Error(string what) => new FormatException($"JSON: {what} at {Pos}");
            public void Ws() { while (Pos < s.Length && (s[Pos] == ' ' || s[Pos] == '\t' || s[Pos] == '\n' || s[Pos] == '\r')) Pos++; }
            char Peek() => Pos < s.Length ? s[Pos] : '\0';

            public object Value(int depth)
            {
                if (depth > MaxDepth) throw Error("too deep");
                char c = Peek();
                switch (c)
                {
                    case '{': return Object(depth);
                    case '[': return Array(depth);
                    case '"': return String();
                    case 't': Word("true"); return true;
                    case 'f': Word("false"); return false;
                    case 'n': Word("null"); return null;
                    default:
                        if (c == '-' || (c >= '0' && c <= '9')) return Number();
                        throw Error(Pos >= s.Length ? "unexpected end" : $"unexpected '{c}'");
                }
            }
            void Word(string w) { if (string.CompareOrdinal(s, Pos, w, 0, w.Length) != 0) throw Error("bad literal"); Pos += w.Length; }

            JsonObject Object(int depth)
            {
                var o = new JsonObject(); Pos++; Ws();
                if (Peek() == '}') { Pos++; return o; }
                while (true)
                {
                    Ws(); if (Peek() != '"') throw Error("expected key");
                    string k = String(); Ws();
                    if (Peek() != ':') throw Error("expected ':'"); Pos++; Ws();
                    o.Set(k, Value(depth + 1)); Ws();
                    char c = Peek(); Pos++;
                    if (c == ',') continue;
                    if (c == '}') return o;
                    Pos--; throw Error("expected ',' or '}'");
                }
            }

            List<object> Array(int depth)
            {
                var a = new List<object>(); Pos++; Ws();
                if (Peek() == ']') { Pos++; return a; }
                while (true)
                {
                    Ws(); a.Add(Value(depth + 1)); Ws();
                    char c = Peek(); Pos++;
                    if (c == ',') continue;
                    if (c == ']') return a;
                    Pos--; throw Error("expected ',' or ']'");
                }
            }

            string String()
            {
                Pos++; // opening quote
                StringBuilder sb = null; int run = Pos;
                while (true)
                {
                    if (Pos >= s.Length) throw Error("unterminated string");
                    char c = s[Pos];
                    if (c == '"') { string tail = s.Substring(run, Pos - run); Pos++; return sb == null ? tail : sb.Append(tail).ToString(); }
                    if (c < ' ') throw Error("control character in string");
                    if (c != '\\') { Pos++; continue; }
                    sb ??= new StringBuilder(); sb.Append(s, run, Pos - run); Pos++;
                    if (Pos >= s.Length) throw Error("bad escape");
                    char e = s[Pos++];
                    switch (e)
                    {
                        case '"': sb.Append('"'); break;
                        case '\\': sb.Append('\\'); break;
                        case '/': sb.Append('/'); break;
                        case 'b': sb.Append('\b'); break;
                        case 'f': sb.Append('\f'); break;
                        case 'n': sb.Append('\n'); break;
                        case 'r': sb.Append('\r'); break;
                        case 't': sb.Append('\t'); break;
                        case 'u':
                            if (Pos + 4 > s.Length) throw Error("bad \\u escape");
                            int code = 0;
                            for (int i = 0; i < 4; i++)
                            {
                                char h = s[Pos++]; int d = h >= '0' && h <= '9' ? h - '0' : h >= 'a' && h <= 'f' ? h - 'a' + 10 : h >= 'A' && h <= 'F' ? h - 'A' + 10 : -1;
                                if (d < 0) throw Error("bad \\u escape"); code = code * 16 + d;
                            }
                            sb.Append((char)code); break; // surrogate pairs arrive as two escapes and join up naturally
                        default: Pos--; throw Error("bad escape");
                    }
                    run = Pos;
                }
            }

            double Number()
            {
                int start = Pos;
                if (Peek() == '-') Pos++;
                if (Peek() == '0') Pos++;
                else if (Peek() >= '1' && Peek() <= '9') while (Peek() >= '0' && Peek() <= '9') Pos++;
                else throw Error("bad number");
                if (Peek() == '.') { Pos++; if (!(Peek() >= '0' && Peek() <= '9')) throw Error("bad fraction"); while (Peek() >= '0' && Peek() <= '9') Pos++; }
                if (Peek() == 'e' || Peek() == 'E')
                {
                    Pos++; if (Peek() == '+' || Peek() == '-') Pos++;
                    if (!(Peek() >= '0' && Peek() <= '9')) throw Error("bad exponent"); while (Peek() >= '0' && Peek() <= '9') Pos++;
                }
                string text = s.Substring(start, Pos - start);
                // JSON.parse("1e400") is Infinity; Mono's double.Parse throws OverflowException instead (PC 2026-12-10)
                try { return Nearest(text, double.Parse(text, NumberStyles.Float, CultureInfo.InvariantCulture)); }
                catch (OverflowException) { return text[0] == '-' ? double.NegativeInfinity : double.PositiveInfinity; }
            }
        }

        // ------------------------------------------------------------------ writing
        /// <summary>Serialise null, bool, string, any numeric type, JsonObject, IDictionary&lt;string, object&gt; or any IEnumerable.</summary>
        public static string Serialize(object value) { var sb = new StringBuilder(); Write(sb, value, 0); return sb.ToString(); }

        static void Write(StringBuilder sb, object v, int depth)
        {
            if (depth > MaxDepth) throw new InvalidOperationException("JSON: too deep");
            switch (v)
            {
                case null: sb.Append("null"); return;
                case bool b: sb.Append(b ? "true" : "false"); return;
                case string s: WriteString(sb, s); return;
                case double d: WriteNumber(sb, d); return;
                case float f: WriteNumber(sb, f); return;
                case int i: sb.Append(i.ToString(CultureInfo.InvariantCulture)); return;
                case long l: WriteNumber(sb, l); return;
                case short or byte or sbyte or ushort or uint or ulong or decimal: WriteNumber(sb, Convert.ToDouble(v, CultureInfo.InvariantCulture)); return;
                case JsonObject o:
                {
                    sb.Append('{'); bool first = true;
                    foreach (var kv in o) { if (!first) sb.Append(','); first = false; WriteString(sb, kv.Key); sb.Append(':'); Write(sb, kv.Value, depth + 1); }
                    sb.Append('}'); return;
                }
                case IDictionary<string, object> dict:
                {
                    sb.Append('{'); bool first = true;
                    foreach (var kv in dict) { if (!first) sb.Append(','); first = false; WriteString(sb, kv.Key); sb.Append(':'); Write(sb, kv.Value, depth + 1); }
                    sb.Append('}'); return;
                }
                case IEnumerable list:
                {
                    sb.Append('['); bool first = true;
                    foreach (var x in list) { if (!first) sb.Append(','); first = false; Write(sb, x, depth + 1); }
                    sb.Append(']'); return;
                }
                default: throw new ArgumentException("JSON: cannot write " + v.GetType().Name);
            }
        }

        /// <summary>JSON.stringify string escaping: quote, backslash, \b \f \n \r \t, other control characters and lone surrogates
        /// as \uXXXX; everything else (including '/' and non-ASCII) as is.</summary>
        public static void WriteString(StringBuilder sb, string s)
        {
            sb.Append('"');
            for (int i = 0; i < s.Length; i++)
            {
                char c = s[i];
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\b': sb.Append("\\b"); break;
                    case '\f': sb.Append("\\f"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < ' ') { Hex(sb, c); break; }
                        if (char.IsHighSurrogate(c)) { if (i + 1 < s.Length && char.IsLowSurrogate(s[i + 1])) { sb.Append(c).Append(s[++i]); } else Hex(sb, c); break; }
                        if (char.IsLowSurrogate(c)) { Hex(sb, c); break; }
                        sb.Append(c); break;
                }
            }
            sb.Append('"');
        }
        static void Hex(StringBuilder sb, char c) => sb.Append("\\u").Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));

        public static void WriteNumber(StringBuilder sb, double v) => sb.Append(FormatNumber(v));

        /// <summary>ECMAScript Number::toString for finite numbers (what JSON.stringify prints): the shortest digits that round-trip,
        /// plain notation for 1e-7 &lt; |v| &lt; 1e21, otherwise "1.5e+21" / "1e-7". -0 → "0"; NaN / ±Infinity → "null" (JSON has no such numbers).</summary>
        public static string FormatNumber(double v)
        {
            if (double.IsNaN(v) || double.IsInfinity(v)) return "null";
            if (v == 0) return "0";
            if (Math.Abs(v) < 1e15 && v == Math.Floor(v)) return ((long)v).ToString(CultureInfo.InvariantCulture); // fast path: integers
            // Shortest correctly-rounded digits that read back as the same double. A normal double whose shortest form has ≤ 15 digits
            // prints exactly that at 15 (trailing zeros trimmed); subnormals carry fewer bits, so they start from 1 digit. Every runtime
            // (.NET, Mono, IL2CPP) formats "E0".."E14" exactly; 16–17 digits come from "R", which is shortest on .NET Core 3+ and at worst
            // 17 digits (still exact) on older formatters — protocol values (cm / mrad rounded) never get there.
            string s = null;
            for (int p = Math.Abs(v) < 2.2250738585072014e-308 ? 1 : 15; p <= 15 && s == null; p++)
            {
                string e = v.ToString("E" + (p - 1), CultureInfo.InvariantCulture);
                if (ReadsBack(e, v)) s = e;   // Mono: "1.79769313486232E+308" overflows instead of ∞ → not this one
            }
            // 16–17 digits: Unity's Mono "R" prints 17 digits where JS prints 16 (PC 2026-12-10: -0.46364760900080609 vs
            // -0.4636476090008061). "G17" is exact on every runtime; round its digits to 16 by hand and keep that if it reads back.
            s ??= Shortest16or17(v);
            Decompose(s, out bool neg, out string digits, out int n);
            int k = digits.Length;
            var sb = new StringBuilder(); if (neg) sb.Append('-');
            if (k <= n && n <= 21) sb.Append(digits).Append('0', n - k);
            else if (0 < n && n <= 21) sb.Append(digits, 0, n).Append('.').Append(digits, n, k - n);
            else if (-6 < n && n <= 0) sb.Append("0.").Append('0', -n).Append(digits);
            else
            {
                sb.Append(digits[0]); if (k > 1) sb.Append('.').Append(digits, 1, k - 1);
                sb.Append('e').Append(n - 1 >= 0 ? '+' : '-').Append(Math.Abs(n - 1).ToString(CultureInfo.InvariantCulture));
            }
            return sb.ToString();
        }

        /// <summary>The 16-digit form of v when it reads back as v, else the exact 17-digit "G17" form (decimal rounding done here,
        /// not by the runtime's formatter, so .NET, Mono and IL2CPP agree).</summary>
        static string Shortest16or17(double v)
        {
            // round the EXACT binary value, not a runtime's 17-digit string: dotnet's double rounding gave …647 for
            // 0.9847028255462646, and Unity's Mono "G17" itself is off by one (…813 for -2654.6096801757812) (PC 2026-12-10)
            ExactDigits(v, out bool neg, out string d, out int n);
            string last = null;
            for (int p = 16; p <= 17; p++)
            {
                if (d.Length <= p) return (neg ? "-" : "") + "0." + d + "E" + n.ToString(CultureInfo.InvariantCulture);
                bool up = d[p] > '5' || (d[p] == '5' && (d.Length > p + 1 || (d[p - 1] - '0') % 2 == 1));   // exact ties: to even
                var r = d.Substring(0, p).ToCharArray(); int carry = up ? 1 : 0;
                for (int i = p - 1; i >= 0 && carry > 0; i--) { if (r[i] == '9') r[i] = '0'; else { r[i]++; carry = 0; } }
                string dp = carry > 0 ? "1" + new string(r) : new string(r); int np = carry > 0 ? n + 1 : n;
                last = (neg ? "-" : "") + "0." + dp + "E" + np.ToString(CultureInfo.InvariantCulture);
                if (ReadsBack(last, v)) return last;
            }
            return last;   // 17 correctly rounded digits always identify the double
        }

        /// <summary>Does this decimal text read back as exactly v? (Mono-safe: overflow → no, parse corrected by <see cref="Nearest"/>.)</summary>
        static bool ReadsBack(string text, double v)
        {
            try { return Nearest(text, double.Parse(text, NumberStyles.Float, CultureInfo.InvariantCulture)) == v; }
            catch (OverflowException) { return false; }
        }

        /// <summary>The double nearest to the decimal text, as JSON.parse gives (ties to even). Unity's Mono double.Parse can be one
        /// unit off ("-98.76" read back unequal, PC 2026-12-10), so the parsed value and its two neighbours are compared exactly.</summary>
        public static double Nearest(string text, double approx)
        {
            if (approx == 0 || double.IsInfinity(approx) || double.IsNaN(approx)) return approx;
            // text → D·10^k (D ≥ 0)
            string t = text.TrimStart('-', '+'); int ei = t.IndexOfAny(new[] { 'e', 'E' });
            int k = ei >= 0 ? int.Parse(t.Substring(ei + 1), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture) : 0;
            string mant = ei >= 0 ? t.Substring(0, ei) : t; int dot = mant.IndexOf('.');
            if (dot >= 0) { k -= mant.Length - dot - 1; mant = mant.Remove(dot, 1); }
            // fast exact path (Clinger): ≤ 15 digits and |k| ≤ 22 → one IEEE multiply/divide of two exact doubles is correctly rounded
            string sig = mant.TrimStart('0');
            if (sig.Length <= 15 && k >= -22 && k <= 22)
            {
                double dd = sig.Length == 0 ? 0 : long.Parse(sig, CultureInfo.InvariantCulture), r = k >= 0 ? dd * Pow10[k] : dd / Pow10[-k];
                return approx < 0 ? -r : r;
            }
            var D = System.Numerics.BigInteger.Parse(mant, CultureInfo.InvariantCulture);
            double a = Math.Abs(approx); long bits = BitConverter.DoubleToInt64Bits(a);
            var cands = new[] { a, BitConverter.Int64BitsToDouble(bits + 1), bits > 1 ? BitConverter.Int64BitsToDouble(bits - 1) : a };
            // every candidate is m·2^e; scale everything by 2^s2·10^s10 so all values are integers
            int s2 = 0; foreach (var c in cands) { Split(c, out _, out int e); s2 = Math.Max(s2, -e); }
            int s10 = Math.Max(0, -k);
            var T = D * System.Numerics.BigInteger.Pow(10, k + s10) * System.Numerics.BigInteger.Pow(2, s2);
            double best = a; System.Numerics.BigInteger bestDist = default; bool first = true;
            foreach (var c in cands)
            {
                if (double.IsInfinity(c)) continue;
                Split(c, out var m, out int e);
                var X = m * System.Numerics.BigInteger.Pow(2, e + s2) * System.Numerics.BigInteger.Pow(10, s10);
                var dist = System.Numerics.BigInteger.Abs(X - T);
                if (first || dist < bestDist || (dist == bestDist && (BitConverter.DoubleToInt64Bits(c) & 1) == 0)) { best = c; bestDist = dist; first = false; }
            }
            return approx < 0 ? -best : best;
        }

        static readonly double[] Pow10 = { 1e0, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14, 1e15, 1e16, 1e17, 1e18, 1e19, 1e20, 1e21, 1e22 };

        static void Split(double a, out System.Numerics.BigInteger m, out int e)
        {
            long bits = BitConverter.DoubleToInt64Bits(a); int be = (int)((bits >> 52) & 0x7FF); long frac = bits & ((1L << 52) - 1);
            m = be == 0 ? frac : frac | (1L << 52); e = be == 0 ? -1074 : be - 1075;
        }

        /// <summary>All decimal digits of |v| exactly (a double is m·2^e, so its decimal expansion is finite): digits without
        /// leading/trailing zeros and n with |v| = 0.digits × 10^n.</summary>
        static void ExactDigits(double v, out bool neg, out string digits, out int n)
        {
            neg = v < 0; long bits = BitConverter.DoubleToInt64Bits(Math.Abs(v));
            int be = (int)((bits >> 52) & 0x7FF); long frac = bits & ((1L << 52) - 1);
            System.Numerics.BigInteger m = be == 0 ? frac : frac | (1L << 52); int e = be == 0 ? -1074 : be - 1075;
            string all; int pointAfter;
            if (e >= 0) { all = (m << e).ToString(CultureInfo.InvariantCulture); pointAfter = all.Length; }
            else { all = (m * System.Numerics.BigInteger.Pow(5, -e)).ToString(CultureInfo.InvariantCulture); pointAfter = all.Length + e; }
            int lead = 0; while (lead < all.Length - 1 && all[lead] == '0') lead++;
            digits = all.Substring(lead).TrimEnd('0'); n = pointAfter - lead;
            if (digits.Length == 0) { digits = "0"; n = 1; }
        }

        /// <summary>Any .NET number text ("1.25E-007", "0.30000000000000004", "1E+21", "123") → sign, significant digits d1…dk without
        /// leading / trailing zeros, and n such that |value| = 0.d1…dk × 10^n.</summary>
        static void Decompose(string s, out bool neg, out string digits, out int n)
        {
            neg = s[0] == '-'; if (neg || s[0] == '+') s = s.Substring(1);
            int ei = s.IndexOfAny(new[] { 'E', 'e' });
            int exp = ei >= 0 ? int.Parse(s.Substring(ei + 1), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture) : 0;
            string m = ei >= 0 ? s.Substring(0, ei) : s;
            int dot = m.IndexOf('.');
            string intPart = dot >= 0 ? m.Substring(0, dot) : m, all = intPart + (dot >= 0 ? m.Substring(dot + 1) : "");
            n = intPart.Length + exp;
            int lead = 0; while (lead < all.Length - 1 && all[lead] == '0') lead++;
            n -= lead; digits = all.Substring(lead).TrimEnd('0'); if (digits.Length == 0) { digits = "0"; n = 1; }
        }

        /// <summary>JavaScript Math.round: nearest integer, halves toward +∞ (Math.Round would round halves to even).</summary>
        public static double JsRound(double v)
        {
            if (double.IsNaN(v) || double.IsInfinity(v)) return v;
            double f = Math.Floor(v); return v - f >= 0.5 ? f + 1 : f;
        }
    }
}
