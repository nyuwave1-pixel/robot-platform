using System;
using System.Collections.Concurrent;
using System.Collections.Generic;

namespace SpecialSoldier.Core.Net
{
    public enum NetTransportState { Idle, Connecting, Open, Closed }

    /// <summary>A message pipe to the multiplayer server (one JSON text per message). Poll-style so game code only ever runs on the
    /// main thread: the transport may receive on any thread, the game drains <see cref="TryReceive"/> once per frame.
    /// When the connection ends (closed, refused, dropped) the transport queues one <see cref="DisconnectedMessage"/>, the same
    /// synthetic message the web client's WsTransport hands to mp.js, so the session sees a <see cref="DisconnectedEvent"/>.</summary>
    public interface INetTransport : IDisposable
    {
        NetTransportState State { get; }
        /// <summary>Why the connection ended (null while fine).</summary>
        string Error { get; }
        /// <summary>Open a connection (returns at once; State goes Connecting → Open or Closed).</summary>
        void Connect(string url);
        /// <summary>Queue a message. Messages queued while Connecting go out once Open; after Closed they are dropped.</summary>
        void Send(string message);
        /// <summary>Next received message, oldest first. Main thread.</summary>
        bool TryReceive(out string message);
        void Close();
    }

    public static class NetTransport
    {
        /// <summary>What a transport queues when its connection ends (transport.js: { k: 'disconnected', f: 'server' }).</summary>
        public const string DisconnectedMessage = "{\"k\":\"disconnected\",\"f\":\"server\"}";

        /// <summary>Full WebSocket URL for a room on the dedicated server: "ws://host:8787" + "/?room=…&amp;id=…&amp;name=…".</summary>
        public static string RoomUrl(string server, string room, string id, string name, string team = null)
        {
            string s = (server ?? "").Trim(); int q = s.IndexOf('?'); if (q >= 0) s = s.Substring(0, q);
            if (!s.EndsWith("/", StringComparison.Ordinal)) s += "/";
            return s + NetMessages.ConnectQuery(room, id, name, team);
        }
    }

    /// <summary>In-memory transport for tests and offline tools: <see cref="Deliver"/> plays the server, <see cref="Sent"/> records
    /// what the client sent. Thread-safe like the real one.</summary>
    public sealed class LoopbackTransport : INetTransport
    {
        readonly ConcurrentQueue<string> inbox = new ConcurrentQueue<string>();
        readonly List<string> sent = new List<string>();
        readonly List<string> pending = new List<string>();
        volatile NetTransportState state = NetTransportState.Idle;

        /// <summary>Open at once on Connect (false: stay Connecting until <see cref="Open"/>, to test queued sends).</summary>
        public bool AutoOpen = true;
        public string Url { get; private set; }
        public NetTransportState State => state;
        public string Error { get; private set; }
        /// <summary>Messages that reached the "server", in order.</summary>
        public IReadOnlyList<string> Sent { get { lock (sent) return sent.ToArray(); } }

        public void Connect(string url) { Url = url; state = NetTransportState.Connecting; if (AutoOpen) Open(); }
        public void Open()
        {
            if (state == NetTransportState.Closed) return;
            state = NetTransportState.Open;
            lock (sent) { sent.AddRange(pending); pending.Clear(); }
        }
        public void Send(string message)
        {
            if (message == null) return;
            lock (sent)
            {
                if (state == NetTransportState.Open) sent.Add(message);
                else if (state == NetTransportState.Connecting || state == NetTransportState.Idle) pending.Add(message);
            }
        }
        /// <summary>A message from the server.</summary>
        public void Deliver(string message) => inbox.Enqueue(message);
        public bool TryReceive(out string message) => inbox.TryDequeue(out message);
        /// <summary>The server dropped us.</summary>
        public void Drop(string why = "dropped") { if (state == NetTransportState.Closed) return; Error = why; state = NetTransportState.Closed; inbox.Enqueue(NetTransport.DisconnectedMessage); }
        public void Close() => Drop(null);
        public void ClearSent() { lock (sent) sent.Clear(); }
        public void Dispose() => Close();
    }
}
