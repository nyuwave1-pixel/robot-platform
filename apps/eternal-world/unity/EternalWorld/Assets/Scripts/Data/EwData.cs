using System;
using System.Collections.Generic;
using UnityEngine;

namespace EternalWorld.Data
{
    /// <summary>
    /// 웹 버전과 같은 원본(shared/data.ts)에서 내보낸 게임 데이터. Resources/ew_data.json 을 읽는다.
    /// 다시 만들 때: apps/eternal-world 에서 npm run export:unity
    /// </summary>
    [Serializable]
    public class EwData
    {
        public int version;
        public ClassDef[] classes;
        public ZoneDef[] zones;
        public MonsterDef[] monsters;
        public NodeDef[] nodes;
        public StrikeDef[] strikes;

        [NonSerialized] Dictionary<string, ClassDef> _classes;
        [NonSerialized] Dictionary<string, ZoneDef> _zones;
        [NonSerialized] Dictionary<string, MonsterDef> _monsters;
        [NonSerialized] Dictionary<string, NodeDef> _nodes;

        static EwData _cached;

        public static EwData Load()
        {
            if (_cached != null) return _cached;
            var asset = Resources.Load<TextAsset>("ew_data");
            if (asset == null) throw new InvalidOperationException("Resources/ew_data.json 이 없습니다 (npm run export:unity)");
            _cached = Parse(asset.text);
            return _cached;
        }

        public static EwData Parse(string json)
        {
            var d = JsonUtility.FromJson<EwData>(json);
            d.Index();
            return d;
        }

        void Index()
        {
            _classes = new Dictionary<string, ClassDef>();
            foreach (var c in classes) _classes[c.id] = c;
            _zones = new Dictionary<string, ZoneDef>();
            foreach (var z in zones) _zones[z.id] = z;
            _monsters = new Dictionary<string, MonsterDef>();
            foreach (var m in monsters) _monsters[m.id] = m;
            _nodes = new Dictionary<string, NodeDef>();
            foreach (var n in nodes) _nodes[n.id] = n;
        }

        public ClassDef Class(string id) => id != null && _classes.TryGetValue(id, out var c) ? c : classes[0];
        public ZoneDef Zone(string id) => id != null && _zones.TryGetValue(id, out var z) ? z : null;
        public MonsterDef Monster(string id) => id != null && _monsters.TryGetValue(id, out var m) ? m : null;
        public NodeDef Node(string id) => id != null && _nodes.TryGetValue(id, out var n) ? n : null;

        public StrikeDef StrikeOf(string classId)
        {
            foreach (var s in strikes) if (s.classId == classId) return s;
            return null;
        }

        /// <summary>채집 장소가 있는 지역</summary>
        public ZoneDef ZoneOfNode(string nodeId)
        {
            foreach (var z in zones) if (Array.IndexOf(z.nodes, nodeId) >= 0) return z;
            return zones[0];
        }

        public static Color Hex(string hex, float mul = 1f)
        {
            if (!ColorUtility.TryParseHtmlString(hex, out var c)) c = Color.magenta;
            return new Color(Mathf.Clamp01(c.r * mul), Mathf.Clamp01(c.g * mul), Mathf.Clamp01(c.b * mul), 1f);
        }
    }

    [Serializable] public class ClassDef { public string id, name, desc, color; public float interval; }
    [Serializable] public class ZoneDef { public string id, name, desc, ground, accent; public int minLevel, maxLevel; public string[] monsters, nodes; }
    [Serializable] public class MonsterDef { public string id, name, color; public int level, hp, atk, def, exp; public bool boss; }
    [Serializable] public class NodeDef { public string id, name, skill; public int reqLevel; public float actionSec; }
    [Serializable] public class StrikeDef { public string id, classId, name, icon; public float cooldown; }
}
