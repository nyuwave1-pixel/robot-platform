// WebGL players have no sockets in .NET: they use JsTransport (Runtime/Net + Plugins/WebGL/NetSocket.jslib) instead.
// The dotnet test build defines no UNITY_ symbols, so this file is always compiled there.
#if !UNITY_WEBGL || UNITY_EDITOR
using System;
using System.Collections.Concurrent;
using System.IO;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace SpecialSoldier.Core.Net
{
    /// <summary>WebSocket transport for the dedicated server (apps/special-soldier/server/mp-server.mjs) on desktop, mobile and the
    /// Editor: System.Net.WebSockets.ClientWebSocket with a background receive loop into a queue and a single background sender
    /// (ClientWebSocket allows one send at a time). Nothing here calls game code: the main thread drains <see cref="TryReceive"/>.</summary>
    public sealed class WsTransport : INetTransport
    {
        /// <summary>mp-server.mjs maxPayload is 16 KiB per client message; snapshots from the server can be larger.</summary>
        public const int MaxOutgoingBytes = 16 * 1024;
        public static readonly TimeSpan ConnectTimeout = TimeSpan.FromSeconds(8); // transport.js WsTransport: 8 s

        readonly ConcurrentQueue<string> inbox = new ConcurrentQueue<string>();
        readonly ConcurrentQueue<string> outbox = new ConcurrentQueue<string>();
        readonly SemaphoreSlim outSignal = new SemaphoreSlim(0);
        readonly CancellationTokenSource cts = new CancellationTokenSource();
        ClientWebSocket ws;
        int state = (int)NetTransportState.Idle, closedOnce;

        public NetTransportState State => (NetTransportState)Volatile.Read(ref state);
        public string Error { get; private set; }
        /// <summary>Messages sent / received (stats for the HUD and tests).</summary>
        public int SentCount, ReceivedCount;

        public void Connect(string url)
        {
            if (State != NetTransportState.Idle) throw new InvalidOperationException("WsTransport: connect once per instance");
            Volatile.Write(ref state, (int)NetTransportState.Connecting);
            ws = new ClientWebSocket();
            _ = Task.Run(() => Run(new Uri(url)));
        }

        public void Send(string message)
        {
            if (message == null || State == NetTransportState.Closed) return;
            outbox.Enqueue(message); outSignal.Release();
        }

        public bool TryReceive(out string message) => inbox.TryDequeue(out message);

        public void Close() => Finish(null, graceful: true);
        public void Dispose() => Close();

        async Task Run(Uri uri)
        {
            try
            {
                using (var timeout = CancellationTokenSource.CreateLinkedTokenSource(cts.Token))
                {
                    timeout.CancelAfter(ConnectTimeout);
                    await ws.ConnectAsync(uri, timeout.Token).ConfigureAwait(false);
                }
                if (State == NetTransportState.Closed) return;
                Volatile.Write(ref state, (int)NetTransportState.Open);
                _ = Task.Run(SendLoop);
                await ReceiveLoop().ConfigureAwait(false);
            }
            catch (OperationCanceledException) { Finish(cts.IsCancellationRequested ? null : "connection timed out", false); }
            catch (Exception e) { Finish(e.Message, false); }
        }

        async Task ReceiveLoop()
        {
            var buf = new byte[16 * 1024]; var ms = new MemoryStream();
            while (!cts.IsCancellationRequested && ws.State == WebSocketState.Open)
            {
                var r = await ws.ReceiveAsync(new ArraySegment<byte>(buf), cts.Token).ConfigureAwait(false);
                if (r.MessageType == WebSocketMessageType.Close) { Finish(ws.CloseStatusDescription ?? "closed by server", false); return; }
                ms.Write(buf, 0, r.Count);
                if (!r.EndOfMessage) continue;
                inbox.Enqueue(Encoding.UTF8.GetString(ms.GetBuffer(), 0, (int)ms.Length)); ms.SetLength(0);
                Interlocked.Increment(ref ReceivedCount);
            }
            Finish("connection lost", false);
        }

        async Task SendLoop()
        {
            try
            {
                while (!cts.IsCancellationRequested)
                {
                    await outSignal.WaitAsync(cts.Token).ConfigureAwait(false);
                    if (!outbox.TryDequeue(out var m)) continue;
                    var bytes = Encoding.UTF8.GetBytes(m);
                    if (bytes.Length > MaxOutgoingBytes) continue; // the server would drop the whole connection
                    await ws.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, cts.Token).ConfigureAwait(false);
                    Interlocked.Increment(ref SentCount);
                }
            }
            catch (OperationCanceledException) { }
            catch (Exception e) { Finish(e.Message, false); }
        }

        /// <summary>Ends the connection once: state Closed, one disconnected message for the session, sockets released.</summary>
        void Finish(string error, bool graceful)
        {
            if (Interlocked.Exchange(ref closedOnce, 1) == 1) return;
            Error = error; Volatile.Write(ref state, (int)NetTransportState.Closed);
            inbox.Enqueue(NetTransport.DisconnectedMessage);
            var sock = ws;
            if (graceful && sock != null && sock.State == WebSocketState.Open)
            { // polite close in the background, then stop the loops
                _ = Task.Run(async () =>
                {
                    try { using (var t = new CancellationTokenSource(1000)) await sock.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "bye", t.Token).ConfigureAwait(false); } // sends the close frame; does not wait on the receive loop
                    catch (Exception) { /* closing anyway */ }
                    cts.Cancel(); sock.Dispose();
                });
            }
            else { cts.Cancel(); try { sock?.Dispose(); } catch (Exception) { /* closing anyway */ } }
        }
    }
}
#endif
