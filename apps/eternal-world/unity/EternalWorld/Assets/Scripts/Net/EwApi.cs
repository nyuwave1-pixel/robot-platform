using System;
using System.Text;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.Networking;

namespace EternalWorld.Net
{
    public class ApiException : Exception
    {
        public readonly string Code;
        public readonly long Status;
        public ApiException(string code, long status) : base(code) { Code = code; Status = status; }
    }

    /// <summary>
    /// ETERNAL WORLD 서버 API. 웹 버전과 같은 서버 · 같은 규칙을 쓴다 (성장 · 보상은 서버만 계산).
    /// WebGL 로 같은 서버에서 열면 그 주소를, 에디터 · PC 실행이면 PlayerPrefs "ew_server" 또는 localhost:3301 을 쓴다.
    /// </summary>
    public class EwApi
    {
        const string SessionKey = "ew_session";
        const string GuestCodeKey = "ew_guest_code";
        const string GuestPassKey = "ew_guest_pass";
        public const string ServerKey = "ew_server";

        public string BaseUrl { get; }
        public string Session { get; private set; }

        public EwApi(string baseUrl = null)
        {
            BaseUrl = (baseUrl ?? DefaultBaseUrl()).TrimEnd('/');
            Session = PlayerPrefs.GetString(SessionKey, "");
        }

        public static string DefaultBaseUrl()
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            // 같은 서버에서 열린 경우: https://host/3d/index.html → https://host
            var url = Application.absoluteURL;
            if (!string.IsNullOrEmpty(url)) return new Uri(url).GetLeftPart(UriPartial.Authority);
#endif
            var saved = PlayerPrefs.GetString(ServerKey, "");
            return string.IsNullOrEmpty(saved) ? "http://localhost:3301" : saved;
        }

        public bool HasSession => !string.IsNullOrEmpty(Session);
        public bool HasGuest => PlayerPrefs.HasKey(GuestCodeKey);
        public string GuestCode => PlayerPrefs.GetString(GuestCodeKey, "");

        void SaveSession(string t)
        {
            Session = t ?? "";
            PlayerPrefs.SetString(SessionKey, Session);
            PlayerPrefs.Save();
        }

        public void ClearSession() => SaveSession("");

        // ───────── 인증 ─────────
        public async Task StartGuest()
        {
            var r = await Send<AuthResponse>("POST", "/api/auth/guest", new EmptyRequest());
            SaveSession(r.token);
            PlayerPrefs.SetString(GuestCodeKey, r.guestCode);
            PlayerPrefs.SetString(GuestPassKey, r.guestSecret);
            PlayerPrefs.Save();
        }

        /// <summary>저장된 게스트 코드로 다시 로그인 (세션이 만료됐을 때)</summary>
        public async Task<bool> ResumeGuest()
        {
            if (!HasGuest) return false;
            var r = await Send<AuthResponse>("POST", "/api/auth/login",
                new LoginRequest { code = PlayerPrefs.GetString(GuestCodeKey), secret = PlayerPrefs.GetString(GuestPassKey) });
            SaveSession(r.token);
            return true;
        }

        // ───────── 계정 · 캐릭터 ─────────
        public Task<MeResponse> Me() => Send<MeResponse>("GET", "/api/me", null);
        public async Task<string> CreateCharacter(string name, string classId) =>
            (await Send<IdResponse>("POST", "/api/characters", new CreateCharacterRequest { name = name, classId = classId })).id;
        public Task<CharacterResponse> GetCharacter(string id) => SendCharacter("GET", $"/api/characters/{id}", null);
        public Task<CharacterResponse> SetActivity(string id, Activity a) => SendCharacter("POST", $"/api/characters/{id}/activity", new ActivityRequest { activity = a });
        public Task<CharacterResponse> Claim(string id) => SendCharacter("POST", $"/api/characters/{id}/claim", new EmptyRequest());

        async Task<CharacterResponse> SendCharacter(string method, string path, object body)
        {
            var raw = await SendRaw(method, path, body);
            return ParseCharacter(raw);
        }

        public static CharacterResponse ParseCharacter(string raw)
        {
            var r = JsonUtility.FromJson<CharacterResponse>(raw);
            r.hasSummary = HasNonNull(raw, "summary");
            if (r.character?.activity != null && !HasNonNull(Section(raw, "character"), "activity")) r.character.activity = null;
            return r;
        }

        /// <summary>최상위 필드가 있고 null 이 아닌지 (JsonUtility 가 구분 못 하는 부분)</summary>
        public static bool HasNonNull(string json, string field)
        {
            if (string.IsNullOrEmpty(json)) return false;
            var key = "\"" + field + "\":";
            var i = json.IndexOf(key, StringComparison.Ordinal);
            if (i < 0) return false;
            i += key.Length;
            while (i < json.Length && char.IsWhiteSpace(json[i])) i++;
            return i < json.Length && string.CompareOrdinal(json, i, "null", 0, 4) != 0;
        }

        /// <summary>"field":{...} 의 중괄호 부분만 잘라낸다 (중첩 필드 null 확인용)</summary>
        public static string Section(string json, string field)
        {
            var key = "\"" + field + "\":";
            var i = json.IndexOf(key, StringComparison.Ordinal);
            if (i < 0) return "";
            i = json.IndexOf('{', i);
            if (i < 0) return "";
            int depth = 0; bool str = false;
            for (int j = i; j < json.Length; j++)
            {
                char c = json[j];
                if (str) { if (c == '\\') j++; else if (c == '"') str = false; continue; }
                if (c == '"') str = true;
                else if (c == '{') depth++;
                else if (c == '}' && --depth == 0) return json.Substring(i, j - i + 1);
            }
            return "";
        }

        async Task<T> Send<T>(string method, string path, object body) => JsonUtility.FromJson<T>(await SendRaw(method, path, body));

        async Task<string> SendRaw(string method, string path, object body)
        {
            using var req = new UnityWebRequest(BaseUrl + path, method);
            req.downloadHandler = new DownloadHandlerBuffer();
            if (body != null)
            {
                req.uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes(JsonUtility.ToJson(body)));
                req.SetRequestHeader("Content-Type", "application/json");
            }
            if (HasSession) req.SetRequestHeader("Authorization", "Bearer " + Session);
            req.timeout = 20;
            var tcs = new TaskCompletionSource<bool>();
            req.SendWebRequest().completed += _ => tcs.TrySetResult(true);
            await tcs.Task;
            var text = req.downloadHandler?.text ?? "";
            if (req.result == UnityWebRequest.Result.ConnectionError) throw new ApiException("network", 0);
            if (req.responseCode >= 400 || req.result != UnityWebRequest.Result.Success)
            {
                var code = "network";
                try { var e = JsonUtility.FromJson<ErrorResponse>(text); if (!string.IsNullOrEmpty(e?.error)) code = e.error; } catch { /* 본문이 JSON 이 아님 */ }
                if (code == "unauthorized") ClearSession();
                throw new ApiException(code, req.responseCode);
            }
            return text;
        }
    }
}
