using System;

namespace SpecialSoldier.Core.Net
{
    /// <summary>Island (web / protocol) ↔ Unity world conversions for multiplayer.
    /// <para>Positions: <see cref="IslandTerrain.ToWorld"/> / <see cref="IslandTerrain.ToIsland"/> (z flipped, island (0, 16, −95) is world 0).
    /// Directions and velocities: z flipped only.</para>
    /// <para>Yaw. The web player's camera is three.js rotation (pitch, yaw, 0, 'YXZ') on a camera that looks down −z, so it looks along
    /// island (−sin yaw, −cos yaw) in x/z, and the Authority's spawn yaw uses the same rule (atan2(−dx, −dz) toward the target).
    /// The z flip turns that into Unity (−sin yaw, +cos yaw) = (sin(−yaw), cos(−yaw)). A Unity transform with euler y = θ looks along
    /// (sin θ, cos θ), so θ = −yaw (in degrees) — the same rule as WebAngles.PlayerYawToWorldDeg. Soldier models face +z in both games,
    /// and mp.js draws remotes at yaw + π in three.js (model +z then points along the look direction), so a Unity remote model uses θ too.</para>
    /// <para>Pitch. three.js: positive x rotation tips the −z view up (forward = (…, sin p, …)). Unity: positive x euler tips the view
    /// down (forward.y = −sin x). So Unity pitch degrees = −web pitch. PlayerMotor.Pitch is that Unity euler x.</para></summary>
    public static class NetCoords
    {
        const double Deg = 180.0 / Math.PI, Rad = Math.PI / 180.0;

        public static (double x, double y, double z) ToIsland(double wx, double wy, double wz) => IslandTerrain.ToIsland(wx, wy, wz);
        public static (double x, double y, double z) ToUnity(double ix, double iy, double iz) => IslandTerrain.ToWorld(ix, iy, iz);
        /// <summary>A direction or velocity (no offset): z flips.</summary>
        public static (double x, double y, double z) DirToIsland(double x, double y, double z) => (x, y, -z);
        public static (double x, double y, double z) DirToUnity(double x, double y, double z) => (x, y, -z);

        /// <summary>Web yaw (radians) → Unity euler y (degrees, wrapped into (−180, 180]).</summary>
        public static double YawToUnityDeg(double webYaw) => WrapDeg(-webYaw * Deg);
        /// <summary>Unity euler y (degrees) → web yaw (radians, wrapped into (−π, π]).</summary>
        public static double YawToWeb(double unityYawDeg) => SnapshotBuffer.WrapAngle(-unityYawDeg * Rad);
        /// <summary>Web pitch (radians, + = up) → Unity euler x (degrees, + = down).</summary>
        public static double PitchToUnityDeg(double webPitch) => -webPitch * Deg;
        public static double PitchToWeb(double unityPitchDeg) => -unityPitchDeg * Rad;

        /// <summary>Where a web player looks, island coordinates (three.js YXZ camera looking down −z).</summary>
        public static (double x, double y, double z) WebLook(double yaw, double pitch) => (-Math.Sin(yaw) * Math.Cos(pitch), Math.Sin(pitch), -Math.Cos(yaw) * Math.Cos(pitch));
        /// <summary>Unity Quaternion.Euler(pitchDeg, yawDeg, 0) * Vector3.forward, written out (Core has no UnityEngine).</summary>
        public static (double x, double y, double z) UnityLook(double yawDeg, double pitchDeg)
        {
            double y = yawDeg * Rad, p = pitchDeg * Rad;
            return (Math.Sin(y) * Math.Cos(p), -Math.Sin(p), Math.Cos(y) * Math.Cos(p));
        }

        public static double WrapDeg(double d) { d %= 360.0; if (d > 180.0) d -= 360.0; else if (d <= -180.0) d += 360.0; return d; }
    }
}
