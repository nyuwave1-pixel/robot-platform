// Sends the mission result to the page that embeds the WebGL build (BIT PARK / RobotVerse portal),
// the same message the web game posts: { type: 'game_result', game, score, rp, mission, grade }.
mergeInto(LibraryManager.library, {
  SS_PostGameResult: function (gamePtr, missionPtr, gradePtr, score, rp) {
    try {
      if (window.parent === window) return;
      window.parent.postMessage({ type: 'game_result', game: UTF8ToString(gamePtr), engine: 'unity', score: score, rp: rp,
        mission: UTF8ToString(missionPtr), grade: UTF8ToString(gradePtr) }, '*');
    } catch (e) { /* not embedded or blocked: ignore */ }
  },
  // CLASSIC EDITION button: leave the Unity edition for the Three.js campaign in the same tab (the URL was checked
  // against trusted hosts in Core/EditionLinks before it gets here).
  SS_Navigate: function (urlPtr) {
    try { window.location.assign(UTF8ToString(urlPtr)); } catch (e) { /* blocked: ignore */ }
  },
  // BIT PARK SDK event (fire and forget): { source:'bitpark-game', slug, sdk, event, data } — 'ready', 'levelStart' {level}.
  SS_PortalEvent: function (slugPtr, eventPtr, dataPtr) {
    try {
      if (window.parent === window) return;
      var data = {}; try { data = JSON.parse(UTF8ToString(dataPtr) || '{}'); } catch (e) { data = {}; }
      window.parent.postMessage({ source: 'bitpark-game', slug: UTF8ToString(slugPtr), sdk: '1.0.0', event: UTF8ToString(eventPtr), data: data }, '*');
    } catch (e) { /* not embedded or blocked: ignore */ }
  },
  // PP SHOP (Runtime/PortalShop.cs, docs/game-dev/PORTAL_ECONOMY.md): 1 when a portal page embeds this build.
  SS_IsEmbedded: function () {
    try { return window.parent !== window ? 1 : 0; } catch (e) { return 1; }
  },
  // One BIT PARK SDK call: { source:'bitpark-game', slug, sdk, call, id, args } → the portal answers
  // { source:'bitpark-portal', id, ok, result | error }; the answer goes back to C# as JSON
  // { "req": n, "ok": bool, "result": ..., "error": "..." } via SendMessage(<object>, 'OnPortalReply').
  SS_PortalCall: function (slugPtr, callPtr, argsPtr, req, objPtr, timeoutMs) {
    var slug = UTF8ToString(slugPtr), call = UTF8ToString(callPtr), args = {}, obj = UTF8ToString(objPtr);
    try { args = JSON.parse(UTF8ToString(argsPtr) || '{}'); } catch (e) { args = {}; }
    var send = function (msg) {
      try { (typeof SendMessage === 'function' ? SendMessage : Module.SendMessage)(obj, 'OnPortalReply', JSON.stringify(msg)); } catch (e) { /* object gone */ }
    };
    if (window.parent === window) { send({ req: req, ok: false, error: 'standalone' }); return; }
    var id = slug + '-u' + req, done = false;
    var onMsg = function (e) {
      var m = e.data; if (!m || m.source !== 'bitpark-portal' || m.id !== id) return;
      done = true; window.removeEventListener('message', onMsg);
      send({ req: req, ok: !!m.ok, result: m.ok ? m.result : null, error: m.ok ? null : (m.error || 'portal_error') });
    };
    window.addEventListener('message', onMsg);
    setTimeout(function () { if (done) return; window.removeEventListener('message', onMsg); send({ req: req, ok: false, error: 'portal_timeout' }); }, timeoutMs);
    try { window.parent.postMessage({ source: 'bitpark-game', slug: slug, sdk: '1.0.0', call: call, id: id, args: args }, '*'); }
    catch (e) { done = true; window.removeEventListener('message', onMsg); send({ req: req, ok: false, error: 'portal_gone' }); }
  }
});
