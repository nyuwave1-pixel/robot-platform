// BIT PARK 3D asset library page: reads registry.json, filters, and shows any model in a three.js viewer
// (rotate / zoom / pan, animation clips, wireframe, live triangle and draw-call count).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { decide, shippable } from '../../tools/asset3d/policy.mjs';

const CAT_KO = { CHR: '캐릭터', MON: '몬스터', NPC: 'NPC', WPN: '무기', ARM: '방어구', PET: '펫', MNT: '탈것(동물)', VEH: '차량', BLD: '건물',
  ENV: '환경', PRP: '소품', ITM: '아이템', FX: '이펙트', ANM: '애니메이션', MAT: '재질', UI: 'UI 3D' };
const STATUS_KO = { candidate: '후보', quarantine: '격리', licensed: '라이선스 통과', processed: '가공 완료', approved: '승인', rejected: '반려' };
const DEC_KO = { allow: '사용 가능', attribute: '출처 표기 후 사용', review: '사람 검토 필요', exclude: '상업용 제외', quarantine: '라이선스 불명' };
const RIG_KO = { none: '없음', humanoid: 'Humanoid', generic: 'Generic', rigid: '부품 피벗' };

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (n) => (n == null ? '측정 전' : Number(n).toLocaleString('ko-KR'));
const kb = (b) => (b == null ? '측정 전' : b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.round(b / 1024) + ' KB');
const fileUrl = (f) => (f.repo ? `/_repo/${f.repo}/${f.path}` : `/${f.path}`);

let reg = { assets: [] };
let selected = null;

async function main() {
  try {
    reg = await (await fetch('registry.json', { cache: 'no-store' })).json();
  } catch (e) {
    $('summary').textContent = 'registry.json 을 읽지 못했습니다: ' + e.message;
    return;
  }
  // budget results come from catalog.json (cli.mjs catalog); without it the section just says so
  const budgets = {};
  try { for (const c of (await (await fetch('catalog.json', { cache: 'no-store' })).json()).assets || []) budgets[c.id] = c.budget; } catch { /* catalog missing: no budget section */ }
  for (const a of reg.assets) { a._decision = decide(a.license || {}).decision; a._budget = budgets[a.id] || null; }
  fillSelect('f-category', [...new Set(reg.assets.map((a) => a.category))].sort(), (c) => `${CAT_KO[c] || c} (${c})`);
  fillSelect('f-status', Object.keys(STATUS_KO).filter((s) => reg.assets.some((a) => a.status === s)), (s) => STATUS_KO[s]);
  fillSelect('f-decision', Object.keys(DEC_KO).filter((d) => reg.assets.some((a) => a._decision === d)), (d) => DEC_KO[d]);
  fillSelect('f-game', [...new Set(reg.assets.flatMap((a) => a.games || []))].sort(), (g) => g);
  fillSelect('f-rig', [...new Set(reg.assets.map((a) => a.rig?.type || 'none'))].sort(), (r) => RIG_KO[r] || r);
  for (const id of ['f-q', 'f-category', 'f-status', 'f-decision', 'f-game', 'f-rig', 'f-ship']) $(id).addEventListener('input', render);
  const p = new URLSearchParams(location.search);
  for (const k of ['q', 'category', 'status', 'decision', 'game', 'rig']) if (p.get(k)) $('f-' + k).value = p.get(k);
  render();
  if (p.get('id')) open(p.get('id'));
}

function fillSelect(id, values, label) {
  for (const v of values) $(id).insertAdjacentHTML('beforeend', `<option value="${esc(v)}">${esc(label(v))}</option>`);
}

function filtered() {
  const q = $('f-q').value.trim().toLowerCase();
  const f = { category: $('f-category').value, status: $('f-status').value, decision: $('f-decision').value, game: $('f-game').value, rig: $('f-rig').value };
  return reg.assets.filter((a) => {
    if (f.category && a.category !== f.category) return false;
    if (f.status && a.status !== f.status) return false;
    if (f.decision && a._decision !== f.decision) return false;
    if (f.game && !(a.games || []).includes(f.game)) return false;
    if (f.rig && (a.rig?.type || 'none') !== f.rig) return false;
    if ($('f-ship').checked && !shippable(a)) return false;
    if (q && ![a.id, a.name, a.author, a.source?.site, ...(a.tags || [])].join(' ').toLowerCase().includes(q)) return false;
    return true;
  });
}

function render() {
  const rows = filtered();
  const by = (k) => reg.assets.filter((a) => a.status === k).length;
  $('summary').innerHTML = `<span>전체 <b>${reg.assets.length}</b></span><span>승인 <b>${by('approved')}</b></span><span>가공 완료 <b>${by('processed')}</b></span>`
    + `<span>격리 <b>${by('quarantine')}</b></span><span>반려 <b>${by('rejected')}</b></span><span>표시 <b>${rows.length}</b></span>`;
  $('grid').innerHTML = rows.length ? rows.map(card).join('') : '<div class="empty">조건에 맞는 에셋이 없습니다.</div>';
  for (const el of document.querySelectorAll('.card')) el.addEventListener('click', () => open(el.dataset.id));
}

function card(a) {
  const prev = a.files?.preview;
  const thumb = prev ? `<img src="${esc(fileUrl(prev))}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{textContent:'미리보기 파일 없음'}))">`
    : `<span><span class="cat">${esc(a.category)}</span>미리보기 이미지 없음<br>눌러서 3D로 보기</span>`;
  const st = a.stats || {};
  return `<button class="card${selected === a.id ? ' sel' : ''}" role="listitem" data-id="${esc(a.id)}">
    <div class="thumb">${thumb}</div>
    <div class="body"><div class="name" title="${esc(a.name)}">${esc(a.name)}</div><div class="id">${esc(a.id)}</div>
      <div class="badges"><span class="badge s-${a.status}">${STATUS_KO[a.status] || a.status}</span><span class="badge d-${a._decision}">${DEC_KO[a._decision]}</span></div>
      <div class="meta">${st.triangles != null ? num(st.triangles) + ' tris' : 'tris 측정 전'} · 리그 ${RIG_KO[a.rig?.type] || '없음'}${(st.animations || []).length ? ' · 동작 ' + st.animations.length : ''}</div>
    </div></button>`;
}

// ---------------------------------------------------------------- viewer

let renderer, scene, camera, controls, mixer, current, clock, wire = false, homeView = null;

function initViewer() {
  if (renderer) return;
  const canvas = $('view');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a1f28);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x30281f, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(3, 5, 4);
  scene.add(sun);
  const grid = new THREE.GridHelper(20, 40, 0x3a4252, 0x262c38);
  grid.name = 'grid';
  scene.add(grid);
  camera = new THREE.PerspectiveCamera(40, 1, 0.01, 500);
  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  clock = new THREE.Clock();
  new ResizeObserver(resize).observe(canvas.parentElement);
  $('btn-wire').addEventListener('click', () => { wire = !wire; $('btn-wire').setAttribute('aria-pressed', wire); applyWire(); });
  $('btn-reset').addEventListener('click', () => homeView && frame(homeView));
  renderer.setAnimationLoop(() => {
    const dt = clock.getDelta();
    if (mixer) mixer.update(dt);
    controls.update();
    renderer.render(scene, camera);
    $('live').textContent = `draw calls ${renderer.info.render.calls} · 화면 tris ${renderer.info.render.triangles.toLocaleString('ko-KR')}`;
  });
}

function resize() {
  const el = $('view').parentElement;
  const w = el.clientWidth, h = el.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

function applyWire() {
  current?.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) m.wireframe = wire; });
}

function frame(box) {
  const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  const r = Math.max(size.length() / 2, 0.05);
  const d = r / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.05;
  camera.position.copy(mid).add(new THREE.Vector3(0.75, 0.45, 1).normalize().multiplyScalar(d));
  camera.near = d / 100; camera.far = d * 20; camera.updateProjectionMatrix();
  controls.target.copy(mid);
  controls.update();
}

function disposeCurrent() {
  if (!current) return;
  scene.remove(current);
  current.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    for (const m of [].concat(o.material || [])) {
      for (const v of Object.values(m)) if (v && v.isTexture) v.dispose();
      m.dispose();
    }
  });
  current = null; mixer = null; homeView = null;
  $('clips').innerHTML = '';
}

async function showModel(a) {
  initViewer();
  resize();
  disposeCurrent();
  const f = a.files?.glb || a.files?.fbx || a.files?.source;
  const msg = $('view-msg');
  if (!f) { msg.textContent = '모델 파일이 기록되지 않았습니다.'; return; }
  const ext = (f.format || f.path.split('.').pop()).toLowerCase();
  if (!['glb', 'gltf', 'fbx'].includes(ext)) { msg.textContent = `${ext.toUpperCase()} 은 이 뷰어에서 열 수 없습니다(GLB·glTF·FBX만).`; return; }
  msg.textContent = '불러오는 중…';
  try {
    const url = fileUrl(f);
    const head = await fetch(url, { method: 'HEAD' });
    if (!head.ok) throw new Error(f.committed === false
      ? `이 파일은 저장소에 넣지 않는 단계(${f.path.split('/')[2] || ''})에 있습니다. 이 PC에서 \`cli.mjs fetch ${a.id}\` 또는 \`process ${a.id}\` 를 먼저 실행하세요.`
      : `파일을 찾지 못했습니다: ${f.repo ? f.repo + ':' : ''}${f.path}`);
    let root, clips = [];
    if (ext === 'fbx') { root = await new FBXLoader().loadAsync(url); clips = root.animations || []; }
    else { const g = await new GLTFLoader().loadAsync(url); root = g.scene; clips = g.animations; }
    // only what the player sees: LOD0, no collision hulls (UCX_) - the same rule as tools/asset3d/blender/preview.py
    root.traverse((o) => { if (/(_LOD[1-9]\d*$)|(^U(CX|BX|SP)_)/i.test(o.name)) o.visible = false; });
    current = root;
    scene.add(root);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    root.traverse((o) => { if (o.isMesh && o.visible && (o.parent?.visible ?? true)) box.expandByObject(o); });
    if (box.isEmpty()) box.setFromObject(root);
    homeView = box;
    frame(box);
    applyWire();
    msg.textContent = '';
    if (clips.length) {
      mixer = new THREE.AnimationMixer(root);
      let active = null;
      $('clips').innerHTML = clips.map((c, i) => `<button type="button" data-i="${i}" aria-pressed="false">${esc(c.name)}</button>`).join('');
      for (const b of $('clips').querySelectorAll('button')) b.addEventListener('click', () => {
        if (active) active.fadeOut(0.15);
        active = mixer.clipAction(clips[+b.dataset.i]).reset().fadeIn(0.15).play();
        for (const o of $('clips').querySelectorAll('button')) o.setAttribute('aria-pressed', o === b);
      });
      const idle = [...$('clips').querySelectorAll('button')].find((b) => /idle/i.test(b.textContent)) || $('clips').querySelector('button');
      idle.click();
    }
  } catch (e) {
    msg.textContent = e.message;
  }
}

function open(id) {
  const a = reg.assets.find((x) => x.id === id);
  if (!a) return;
  selected = id;
  for (const el of document.querySelectorAll('.card')) el.classList.toggle('sel', el.dataset.id === id);
  $('detail').hidden = false;
  history.replaceState(null, '', `?id=${encodeURIComponent(id)}`);
  $('info').innerHTML = infoHtml(a);
  showModel(a);
}

const PLATFORM_KO = { pc: 'PC', mobile: '모바일', web: '웹' };
function budgetHtml(b) {
  if (!b) return '<h3>예산 비교</h3><div>catalog.json 이 없어 비교하지 못했습니다 (<code>cli.mjs catalog</code>)</div>';
  const word = { ok: '예산 안', over: '예산 초과', unmeasured: '측정 전 값 있음' }[b.status] || b.status;
  const lines = b.platforms.map((p) => {
    const bits = [...p.over.map((o) => `<span style="color:var(--bad)">${esc(o)}</span>`), ...p.unmeasured.map((u) => `${esc(u)} 측정 전`)];
    return `<li>${PLATFORM_KO[p.platform] || esc(p.platform)} · 삼각형 한도 ${num(p.maxTris)}${p.ratio != null ? ` (${Math.round(p.ratio * 100)}%)` : ''}${bits.length ? ' · ' + bits.join(', ') : ''}</li>`;
  }).join('');
  return `<h3>예산 비교 · ${word}</h3><div>프로필 ${esc(b.profile)}${{ asset: '', game: ' (게임 기본값)', category: ' (분류 기본값)', 'category (games disagree)': ' (게임마다 달라 분류 기본값)' }[b.profileSource] ?? ''} — 참고용이며 승인을 막지 않습니다</div><ul>${lines}</ul>`;
}

function infoHtml(a) {
  const st = a.stats || {}, lic = a.license || {}, src = a.source || {};
  const d = decide(lic);
  const row = (k, v) => `<tr><td>${k}</td><td>${v}</td></tr>`;
  const link = (u) => (u ? (/^https?:/.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a>` : `<code>${esc(u)}</code>`) : '—');
  const files = Object.entries(a.files || {}).map(([k, f]) => `<li><b>${k}</b> <code>${esc((f.repo ? f.repo + ':' : '') + f.path)}</code> ${kb(f.bytes)}${f.committed === false ? ' (저장소 밖)' : ''}<br><code>sha256 ${esc((f.sha256 || '').slice(0, 16))}…</code></li>`).join('');
  return `<h2>${esc(a.name)}</h2><div class="id">${esc(a.id)} · ${CAT_KO[a.category] || a.category}</div>
    <div class="badges" style="margin-top:6px"><span class="badge s-${a.status}">${STATUS_KO[a.status]}</span><span class="badge d-${d.decision}">${DEC_KO[d.decision]}</span>${shippable(a) ? '<span class="badge s-approved">게임 사용 가능</span>' : ''}</div>
    ${a.note ? `<div class="note">${esc(a.note)}</div>` : ''}
    ${d.reasons.length ? `<div class="note">라이선스 판정: ${esc(d.reasons.join(' / '))}</div>` : ''}
    <h3>측정값</h3><table>
      ${row('삼각형', num(st.triangles))}${row('정점', num(st.vertices))}${row('드로우 콜(프리미티브)', num(st.drawCalls))}
      ${row('재질 / 텍스처', `${num(st.materials)} / ${num(st.textures)}`)}${row('최대 텍스처', st.maxTextureSize ? st.maxTextureSize + ' px' : '측정 전')}
      ${row('텍스처 용량', kb(st.textureBytes))}${row('파일 크기', kb(st.bytes))}
      ${row('크기(m, x·y·z)', st.sizeMeters ? st.sizeMeters.map((v) => v.toFixed(2)).join(' × ') : '측정 전')}
      ${row('리그', `${RIG_KO[a.rig?.type] || '없음'}${st.bones ? ` · 본 ${st.bones}` : ''}`)}${row('LOD', a.lods || '없음')}
      ${row('애니메이션', (st.animations || []).length ? esc(st.animations.join(', ')) : '없음')}
      ${row('가공 프로필', a.profile ? esc(a.profile) : '—')}
    </table>
    ${budgetHtml(a._budget)}
    ${a.check ? `<h3>파이프라인 검사 (${esc(a.check.at)})</h3><ul>${[...a.check.problems.map((p) => `<li style="color:var(--bad)">${esc(p)}</li>`), ...a.check.warnings.map((w) => `<li>${esc(w)}</li>`)].join('') || '<li>문제 없음</li>'}</ul>` : ''}
    <h3>출처와 라이선스</h3><table>
      ${row('작가', esc(a.author || '—'))}${row('출처', esc(src.site || src.origin))}${row('원본 페이지', link(src.pageUrl))}${row('다운로드', link(src.downloadUrl))}
      ${row('원본 파일', esc(src.originalFile || '—'))}${row('받은 날', esc(src.downloadedAt || '—'))}
      ${row('라이선스', esc(lic.id))}${row('확인한 곳', link(lic.verifiedFrom))}${row('표기 문구', esc(lic.credit || '—'))}
      ${lic.plan ? row('생성 플랜', esc(lic.plan)) : ''}${lic.note ? row('메모', esc(lic.note)) : ''}${src.existingLedger ? row('기존 대장', link(src.existingLedger)) : ''}
    </table>
    <h3>사용 게임</h3><div>${(a.games || []).map((g) => `<span class="badge">${esc(g)}</span>`).join(' ') || '없음'}</div>
    <h3>승인</h3><div>${a.approval ? `${esc(a.approval.by)} · ${esc(a.approval.at)}${a.approval.licenseNote ? ' · ' + esc(a.approval.licenseNote) : ''}` : a.rejection ? `반려: ${esc(a.rejection.reason)}` : '아직 없음'}</div>
    <h3>파일</h3><ul>${files}</ul>
    <h3>버전</h3><ul>${(a.versions || []).map((v) => `<li>v${v.v} · ${esc(v.at)} · ${esc(v.note)} <code>${esc(v.sha256.slice(0, 12))}</code></li>`).join('')}</ul>`;
}

main();
