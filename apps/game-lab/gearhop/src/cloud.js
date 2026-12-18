// Cloud save through the portal (BIT PARK load/save, signed-in players): the game's chosen localStorage keys follow the
// account to any device. Newest snapshot wins; local keys are never deleted. Outside a portal / signed out it does nothing.
//   const cloud = createCloud(portal, 'my-game', ['my-game.best', 'my-game.daily']); await cloud.pull(); … cloud.push();
export function createCloud(portal, slug, keys) {
  const STAMP = `${slug}.cloudAt`;
  let version = null, busy = false;
  const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const write = (k, v) => { try { if (v == null) return; localStorage.setItem(k, v); } catch { /* private mode */ } };
  return {
    /** Bring the account's snapshot in when it is newer than this device's last sync. Returns true when something changed. */
    async pull() {
      if (!portal.embedded) return false;
      const r = await portal.load(); if (!r) return false;
      version = r.version ?? null;
      const snap = r.exists ? r.data : null; if (!snap || typeof snap !== 'object' || !snap.keys) return false;
      const mine = Number(read(STAMP) || 0); let changed = false;
      for (const k of keys) { const v = snap.keys[k]; if (v == null) continue; if (read(k) == null || (snap.at || 0) > mine) { if (read(k) !== v) { write(k, v); changed = true; } } }
      write(STAMP, String(snap.at || Date.now()));
      return changed;
    },
    /** Send this device's keys up (call after a finished run). Conflicts (another device saved first) retry once. */
    async push() {
      if (!portal.embedded || busy) return; busy = true;
      try {
        const at = Date.now(), data = { at, keys: Object.fromEntries(keys.map((k) => [k, read(k)]).filter(([, v]) => v != null)) };
        let r = await portal.save(data, version);
        if (r && r.ok === false && r.reason === 'conflict') { version = r.server?.version ?? null; r = await portal.save(data, version); }   // another device saved first: ours is newer, write over it
        if (r && r.version != null) version = r.version;
        write(STAMP, String(at));
      } finally { busy = false; }
    },
  };
}
