using System;

namespace EternalWorld.Net
{
    // 서버 응답 모양 (필요한 필드만). 값은 모두 서버가 계산한 것이며 클라이언트는 표시만 한다.
    // JsonUtility 는 null 객체를 빈 객체로 채우므로, 비어 있는지는 IsSet 같은 속성으로 판단한다.

    [Serializable] public class ErrorResponse { public string error; }

    [Serializable] public class AuthResponse { public string token, guestCode, guestSecret; }

    [Serializable] public class AccountInfo { public string id, kind, name, referralCode, guestCode; }
    [Serializable] public class CharSummary { public string id, name, classId; public int level, power; }
    [Serializable] public class Wallet { public long GP, SP; }
    [Serializable] public class MeResponse
    {
        public AccountInfo account;
        public CharSummary[] characters;
        public Wallet wallet;
        public bool attendedToday;
    }

    [Serializable] public class IdResponse { public string id; }

    [Serializable] public class Activity
    {
        public string type, zoneId, monsterId, nodeId;
        public bool IsSet => !string.IsNullOrEmpty(type);
        public static Activity Hunt(string zoneId, string monsterId) => new Activity { type = "hunt", zoneId = zoneId, monsterId = monsterId };
        public static Activity Gather(string nodeId) => new Activity { type = "gather", nodeId = nodeId };
    }

    [Serializable] public class StrikeInfo { public string id; public float mult, cd; public bool IsSet => !string.IsNullOrEmpty(id); }
    [Serializable] public class SkillsInfo { public StrikeInfo strike; }
    [Serializable] public class Derived { public int maxHp, atk, def, power; public float crit, interval; public SkillsInfo skills; }

    [Serializable] public class Character
    {
        public string id, name, classId, lastSettledAt, serverNow;
        public int level, freePoints, kills, deaths, bossRewardsPending;
        public long exp, expToNext, gold;
        public Derived derived;
        public Activity activity;
        public float pendingSec, capSec;
    }

    [Serializable] public class ClaimSummary
    {
        public int seq, kills, deaths, gathers, levelsGained, level;
        public float elapsedSec, usedSec, cappedSec;
        public long exp, gold, skillXp;
        public string skill;
    }

    [Serializable] public class CharacterResponse
    {
        public ClaimSummary summary;
        public Character character;
        /// <summary>서버가 summary 를 null 로 보냈는지 (JsonUtility 는 null 을 구분 못 함)</summary>
        [NonSerialized] public bool hasSummary;
    }

    [Serializable] public class CreateCharacterRequest { public string name, classId; }
    [Serializable] public class LoginRequest { public string code, secret; }
    [Serializable] public class ActivityRequest { public Activity activity; }
    [Serializable] public class EmptyRequest { }
}
