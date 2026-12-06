using System;
using System.Collections.Generic;

namespace SpecialSoldier.Core.Net
{
    /// <summary>A remote player's interpolated pose. K = blend factor between the two reports used (&gt;1 = extrapolating).</summary>
    public struct RemotePose
    {
        public double X, Y, Z, Yaw, Pitch, K; public int Stance;
    }

    /// <summary>Snapshot interpolation for one remote player, mirroring mp.js ingest / updateRemotes: other players are drawn
    /// delay = max(0.1 s, 1.5 × the smoothed report interval) in the past, blended between the two reports around that time;
    /// when the next report is late the motion carries on up to 25 % past the last pair (k ≤ 1.25), then holds. Yaw blends the
    /// short way round (±π wrap). Times are the receiver's local clock in seconds, taken when a report arrives.</summary>
    public sealed class SnapshotBuffer
    {
        public const int Capacity = 24;
        public const double MinDelay = 0.1, DelayIntervals = 1.5, MaxK = 1.25, IntervalCap = 0.5, InitialInterval = 0.1;

        struct Report { public double T, X, Y, Z, Yaw, Pitch; public int Stance; }
        readonly List<Report> buf = new List<Report>(Capacity + 1);
        bool hasLast; double lastT;

        /// <summary>Smoothed time between reports (exponential, 0.8 / 0.2; a single gap counts at most 0.5 s).</summary>
        public double Interval { get; private set; } = InitialInterval;
        public int Count => buf.Count;
        /// <summary>How far in the past remote players are drawn.</summary>
        public double Delay => Math.Max(MinDelay, Interval * DelayIntervals);

        /// <summary>A report arrived at local time t.</summary>
        public void Push(double t, double x, double y, double z, double yaw, double pitch, int stance)
        {
            if (hasLast) Interval = Interval * 0.8 + Math.Min(IntervalCap, t - lastT) * 0.2;
            hasLast = true; lastT = t;
            buf.Add(new Report { T = t, X = x, Y = y, Z = z, Yaw = yaw, Pitch = pitch, Stance = stance });
            if (buf.Count > Capacity) buf.RemoveAt(0);
        }

        /// <summary>Respawn: forget old positions (the interval estimate is kept, like mp.js).</summary>
        public void Clear() => buf.Clear();

        /// <summary>Pose to draw at local time now. False while nothing has been received.</summary>
        public bool Sample(double now, out RemotePose pose)
        {
            pose = default; if (buf.Count == 0) return false;
            double rt = now - Delay;
            Report a = buf[0], c = buf[buf.Count - 1];
            for (int i = 0; i < buf.Count - 1; i++) if (buf[i].T <= rt && buf[i + 1].T >= rt) { a = buf[i]; c = buf[i + 1]; break; }
            // mp.js:176 — when rt is past the newest report the pair is (oldest, newest), so the 25 % runs over the whole buffer span
            double k = c.T > a.T ? Math.Max(0, Math.Min(MaxK, (rt - a.T) / (c.T - a.T))) : 1;
            double dy = WrapAngle(c.Yaw - a.Yaw), k1 = Math.Min(1, k);
            pose = new RemotePose
            {
                X = a.X + (c.X - a.X) * k, Y = a.Y + (c.Y - a.Y) * k, Z = a.Z + (c.Z - a.Z) * k,
                Yaw = a.Yaw + dy * k1, Pitch = a.Pitch + (c.Pitch - a.Pitch) * k1, // mp.js does not draw pitch; blended here without extrapolation
                Stance = c.Stance, K = k,
            };
            return true;
        }

        /// <summary>Angle into (−π, π] (Math.atan2(sin, cos), as mp.js).</summary>
        public static double WrapAngle(double a) => Math.Atan2(Math.Sin(a), Math.Cos(a));
    }

    /// <summary>What this client knows about another player: interpolation buffer, alive flag, team, last weapon.</summary>
    public sealed class RemotePlayer
    {
        /// <summary>mp.js ingest: an 'alive' report within this long after a kill event is a stale pre-death report and is ignored.</summary>
        public const double StaleAliveS = 0.8;

        public readonly string Id;
        public string Name = "?", Team, Weapon = "m4";
        public bool Alive = true;
        public double KilledAt = double.NegativeInfinity;
        public readonly SnapshotBuffer Buffer = new SnapshotBuffer();
        /// <summary>Last spawn point (place the model here until the first report after the respawn arrives).</summary>
        public double SpawnX, SpawnZ, SpawnYaw; public bool HasSpawn;
        /// <summary>Shots carried by the latest report (visual only), or null.</summary>
        public double[][] LastShots;

        public RemotePlayer(string id) { Id = id; }

        /// <summary>A snapshot row / 'st' relay for this player arrived at local time now.</summary>
        public void Ingest(SnapRow row, double now)
        {
            Buffer.Push(now, row.X, row.Y, row.Z, row.Yaw, row.Pitch, row.Stance);
            if (!string.IsNullOrEmpty(row.Weapon)) Weapon = row.Weapon;
            LastShots = row.Shots;
            // the player's own report is the truth for alive/dead, except a stale 'alive' sent just before a kill event arrived
            if (row.Alive == 0 && Alive) Alive = false;
            else if (row.Alive == 1 && !Alive && now - KilledAt > StaleAliveS) Alive = true;
        }
    }
}
