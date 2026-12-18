# Recorded CC0 audio layer for SPECIAL SOLDIER (v0.14).
#   python tools/assets/build_audio.py            (needs ffmpeg on PATH, numpy)
# Downloads each source once from its official CDN into tools/assets/.cache/ (git-ignored), checks the SHA-256 recorded
# below, then trims / slices / normalises into public/audio/*.mp3 and writes public/audio/manifest.json.
# Every source is CC0 1.0 (verified on its Freesound page 2026-11-19) — see docs/ASSET_LICENSES.md.
import hashlib, json, os, subprocess, sys, urllib.request
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
CACHE = os.path.join(HERE, '.cache', 'freesound'); OUT = os.path.join(ROOT, 'public', 'audio')
SR = 44100

# id, file, author, title, page, sha256 of the downloaded preview (None = record on first run)
SRC = {
    'gunshot':   ('166191_2989529', 'ShawnyBoy', 'Gunshot 4.wav', 'https://freesound.org/people/ShawnyBoy/sounds/166191/'),
    'explosion': ('235968_4265427', 'tommccann', 'Explosion_01.wav', 'https://freesound.org/people/tommccann/sounds/235968/'),
    'heli':      ('413655_2531187', 'alegemaate', 'Helicopter', 'https://freesound.org/people/alegemaate/sounds/413655/'),
    'war':       ('387140_2305278', 'frankum', 'Sounds of war 01 (Explosions, shots and more)', 'https://freesound.org/people/frankum/sounds/387140/'),
    'concrete':  ('459964_6253486', 'florianreichelt', 'Footsteps on concrete', 'https://freesound.org/people/florianreichelt/sounds/459964/'),
    'gravel':    ('352870_4187409', 'PotatokingXII', 'Footsteps Dirt Gravel', 'https://freesound.org/people/PotatokingXII/sounds/352870/'),
    'm_menu':    ('155139_2098884', 'burning-mir', 'Action music loop with dark ambient drones', 'https://freesound.org/people/burning-mir/sounds/155139/'),
    'm_combat':  ('716157_10150854', 'Lumamorph', 'Loop. An intense cinematic track for an active episode of your movie', 'https://freesound.org/people/Lumamorph/sounds/716157/'),
    'm_stealth': ('730224_14716160', 'Ncone', 'Suspense Music Loop', 'https://freesound.org/people/Ncone/sounds/730224/'),
}
# OpenGameArt CC0 sources for HOLDOUT (license read on each asset's own page 2026-12-10; Freesound pages are blocked
# from the cloud session, OpenGameArt is not). key: (direct file URL, author, title, page, zip member or None)
OGA = {
    'horn':   ('https://opengameart.org/sites/default/files/theircoming_0.ogg', 'lfa', 'Their Coming (generic horn sound)', 'https://opengameart.org/content/their-coming-generic-horn-sound', None),
    'siren':  ('https://opengameart.org/sites/default/files/siren_0.mp3', 'looneybits', 'Sirens and Alarm Noise', 'https://opengameart.org/content/sirens-and-alarm-noise', None),
    'cannon': ('https://opengameart.org/sites/default/files/cannon_fire_1.ogg', 'Bobjt', 'Battle at sea (cannon_fire_1)', 'https://opengameart.org/content/battle-at-sea', None),
    'clicks': ('https://opengameart.org/sites/default/files/equipmentclicks.wav', 'Anonymous (OpenGameArt)', 'Equipment Clicks II', 'https://opengameart.org/content/equipment-clicks-ii', None),
    'box':    ('https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip', 'rubberduck', '100 CC0 SFX (wooded_box_open.ogg)', 'https://opengameart.org/content/100-cc0-sfx', 'wooded_box_open.ogg'),
    'gong':   ('https://opengameart.org/sites/default/files/100-CC0-SFX_0.zip', 'rubberduck', '100 CC0 SFX (gong_01.ogg)', 'https://opengameart.org/content/100-cc0-sfx', 'gong_01.ogg'),
}
SHA = {}  # filled from sha256.json so a changed upstream file is noticed
SHA_FILE = os.path.join(HERE, 'audio_sha256.json')


def fetch(key):
    fid = SRC[key][0]; path = os.path.join(CACHE, f'{fid}-hq.mp3')
    if not os.path.exists(path):
        os.makedirs(CACHE, exist_ok=True)
        url = f'https://cdn.freesound.org/previews/{fid[:3]}/{fid}-hq.mp3'
        print('download', url); urllib.request.urlretrieve(url, path)
    h = hashlib.sha256(open(path, 'rb').read()).hexdigest()
    if key in SHA and SHA[key] != h:
        sys.exit(f'SHA-256 mismatch for {key}: {h} != {SHA[key]} (upstream file changed — re-check its license page)')
    SHA[key] = h
    return path


def fetch_oga(key):
    url, member = OGA[key][0], OGA[key][4]; path = os.path.normpath(os.path.join(CACHE, '..', 'oga', os.path.basename(url)))
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True); print('download', url); urllib.request.urlretrieve(url, path)
    h = hashlib.sha256(open(path, 'rb').read()).hexdigest()
    if key in SHA and SHA[key] != h:
        sys.exit(f'SHA-256 mismatch for {key}: {h} != {SHA[key]} (upstream file changed — re-check its license page)')
    SHA[key] = h
    if member:
        import zipfile; out = path + '.' + member
        if not os.path.exists(out): open(out, 'wb').write(zipfile.ZipFile(path).read(member))
        return out
    return path


def pcm(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def enc(name, src, ss=0.0, t=None, fade=0.05, fadein=0.0, stereo=False, kbps=96, norm=-16, lim=False):
    out = os.path.join(OUT, name + '.mp3')
    af = [f'loudnorm=I={norm}:TP=-1.5:LRA=11']
    if fadein: af.insert(0, f'afade=t=in:d={fadein}')
    if t and fade: af.append(f'afade=t=out:st={max(0, t - fade):.3f}:d={fade}')
    if lim: af.append('alimiter=limit=0.7:level=false')  # short clips: loudnorm alone pushes peaks to 0 dBFS
    cmd = ['ffmpeg', '-v', 'error', '-y', '-ss', f'{ss:.3f}', '-i', src] + (['-t', f'{t:.3f}'] if t else []) + \
          ['-af', ','.join(af), '-ar', str(SR), '-ac', '2' if stereo else '1', '-b:a', f'{kbps}k', out]
    subprocess.run(cmd, check=True)
    return name


def steps(key, prefix, n=4):
    """Slice single footsteps: 10 ms RMS envelope → strongest onsets at least 0.28 s apart."""
    path = fetch(key); x = pcm(path); hop = SR // 100
    env = np.sqrt(np.convolve(x * x, np.ones(hop) / hop, mode='same'))[::hop]
    rise = np.maximum(0, np.diff(env, prepend=env[0])); peaks = []
    for i in np.argsort(-rise):
        if env[i] < env.max() * 0.25: continue
        if all(abs(i - p) > 28 for p in peaks): peaks.append(int(i))
        if len(peaks) >= n: break
    names = []; L = int(0.32 * SR); fade = np.linspace(1, 0, int(0.12 * SR)) ** 2
    for k, p in enumerate(sorted(peaks)):
        s = int(max(0, p / 100 - 0.02) * SR); seg = x[s:s + L].copy(); seg[-len(fade):] *= fade[:len(seg[-len(fade):])]
        seg *= 0.6 / max(1e-6, np.abs(seg).max())  # peak −4.4 dBFS: loudnorm over-boosts 0.3 s clips into clipping
        name = f'{prefix}{k + 1}'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '96k', os.path.join(OUT, name + '.mp3')], input=seg.astype(np.float32).tobytes(), check=True)
        names.append(name)
    return names


def main():
    if os.path.exists(SHA_FILE): SHA.update(json.load(open(SHA_FILE)))
    os.makedirs(OUT, exist_ok=True); files = {}
    if 'hold' in sys.argv[1:]:  # only the HOLDOUT set: leaves the other encoded files byte-for-byte as they are
        man = json.load(open(os.path.join(OUT, 'manifest.json'))); files = man['files']; hold(files); write(files, man['sources']); return
    files['shot'] = enc('shot', fetch('gunshot'), 0, 1.55, fade=0.6, norm=-16)
    files['explosion'] = enc('explosion', fetch('explosion'), 0, 6.3, fade=2.0, norm=-14)
    files['heli'] = enc('heli', fetch('heli'), 0.5, 9.0, fade=0.05, fadein=0.05, norm=-18)
    files['battle'] = enc('battle', fetch('war'), 4.0, 48.0, fade=3.0, fadein=3.0, kbps=64, norm=-22)
    files['step_concrete'] = steps('concrete', 'step_concrete')
    files['step_gravel'] = steps('gravel', 'step_gravel')
    for k, name in (('m_menu', 'music_menu'), ('m_combat', 'music_combat'), ('m_stealth', 'music_stealth')):
        files[name] = enc(name, fetch(k), 0, None, fade=0, stereo=True, kbps=112, norm=-18)
    hold(files)
    credits = [{'key': k, 'freesound_id': v[0].split('_')[0], 'author': v[1], 'title': v[2], 'url': v[3], 'license': 'CC0 1.0', 'sha256': SHA[k]} for k, v in SRC.items()]
    write(files, credits)


def hold(files):
    """HOLDOUT (v0.31): wave horn, armour-wave siren, fire-base mortar report, supply crate + ammo clicks; v0.32 medal gong."""
    files['hold_horn'] = enc('hold_horn', fetch_oga('horn'), 0, 3.3, fade=0.6, norm=-15, lim=True)
    files['hold_siren'] = enc('hold_siren', fetch_oga('siren'), 3.5, 4.0, fade=0.5, fadein=0.03, norm=-17, lim=True)
    files['mortar_fire'] = enc('mortar_fire', fetch_oga('cannon'), 0, 2.6, fade=1.2, norm=-16, lim=True)
    files['crate_open'] = enc('crate_open', fetch_oga('box'), 0, 0.37, fade=0.08, norm=-16, lim=True)
    files['ammo_pick'] = enc('ammo_pick', fetch_oga('clicks'), 1.95, 0.8, fade=0.1, norm=-17, lim=True)
    files['hold_medal'] = enc('hold_medal', fetch_oga('gong'), 0, 1.4, fade=0.5, norm=-16, lim=True)


def write(files, credits):
    credits = [c for c in credits if c['key'] not in OGA] + [{'key': k, 'source': 'opengameart', 'author': v[1], 'title': v[2], 'url': v[3], 'file': v[0], 'license': 'CC0 1.0', 'sha256': SHA[k]} for k, v in OGA.items()]
    json.dump({'files': files, 'sources': credits}, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
    json.dump(SHA, open(SHA_FILE, 'w'), indent=1)
    total = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print('public/audio:', len(os.listdir(OUT)), 'files,', total // 1024, 'kB')


if __name__ == '__main__':
    main()
