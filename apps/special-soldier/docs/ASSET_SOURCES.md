# 에셋 출처 (Asset sources)

각 출처 페이지에서 2026-11-19에 라이선스를 직접 확인했다. Freesound 파일 URL 형식:
`https://cdn.freesound.org/previews/<id 앞 3자리>/<id>_<user id>-hq.mp3`

## 오디오 — Freesound (CC0 1.0)

| 키 (build_audio.py) | 페이지 | 제작자 | 원본 길이 | 사용 구간 |
|---|---|---|---|---|
| gunshot | https://freesound.org/people/ShawnyBoy/sounds/166191/ | ShawnyBoy | 2.67 s | 0–1.55 s |
| explosion | https://freesound.org/people/tommccann/sounds/235968/ | tommccann | 7.80 s | 0–6.3 s |
| heli | https://freesound.org/people/alegemaate/sounds/413655/ | alegemaate | 9.99 s | 0.5–9.5 s 루프 |
| war | https://freesound.org/people/frankum/sounds/387140/ | frankum | 122.2 s | 4–52 s |
| concrete | https://freesound.org/people/florianreichelt/sounds/459964/ | florianreichelt | 19.8 s | 발걸음 4개 자동 분리 |
| gravel | https://freesound.org/people/PotatokingXII/sounds/352870/ | PotatokingXII | 35.0 s | 발걸음 4개 자동 분리 |
| m_menu | https://freesound.org/people/burning-mir/sounds/155139/ | burning-mir | 29.1 s | 전체 루프 |
| m_combat | https://freesound.org/people/Lumamorph/sounds/716157/ | Lumamorph | 17.5 s | 전체 루프 |
| m_stealth | https://freesound.org/people/Ncone/sounds/730224/ | Ncone | 20.9 s | 전체 루프 |

## 오디오 — OpenGameArt (CC0 1.0, HOLDOUT v0.31)

2026-12-10 각 에셋 페이지에서 CC0 를 직접 확인했다(클라우드 세션에서 Freesound 페이지는 막혀 라이선스 확인이 안 돼서 OpenGameArt 를 썼다).
`python tools/assets/build_audio.py hold` 는 이 다섯 개만 다시 만들고 다른 파일은 그대로 둔다.

| 키 (build_audio.py) | 페이지 | 제작자 | 원본 길이 | 사용 구간 → 게임 파일 | 쓰는 곳 |
|---|---|---|---|---|---|
| horn | https://opengameart.org/content/their-coming-generic-horn-sound | lfa | 14.0 s | 0–3.3 s → `hold_horn.mp3` | 웨이브 시작 |
| siren | https://opengameart.org/content/sirens-and-alarm-noise | looneybits | 41.3 s | 3.5–7.5 s → `hold_siren.mp3` | 장갑 웨이브(5의 배수) 시작 |
| cannon | https://opengameart.org/content/battle-at-sea (`cannon_fire_1.ogg`) | Bobjt | 3.6 s | 0–2.6 s → `mortar_fire.mp3` | 박격포 발사음 5발(탄착 약 2초 전) |
| box | https://opengameart.org/content/100-cc0-sfx (zip 안 `wooded_box_open.ogg`) | rubberduck | 0.37 s | 전체 → `crate_open.mp3` | 보급 상자에서 구급킷 구매 |
| gong | https://opengameart.org/content/100-cc0-sfx (zip 안 `gong_01.ogg`) | rubberduck | 1.42 s | 0–1.4 s → `hold_medal.mp3` | HOLDOUT 결과 화면에서 새 메달 |
| clicks | https://opengameart.org/content/equipment-clicks-ii | 익명 업로드 | 5.7 s | 1.95–2.75 s → `ammo_pick.mp3` | 무료 탄약 보급 |

라이선스 원문: https://creativecommons.org/publicdomain/zero/1.0/

## 텍스처 — Poly Haven (CC0 1.0)

`src/assets/tex/CREDITS.txt` 의 12종(v0.16: hessian_230 → burlap, `ONLY=burlap` 로 해당 세트만 재생성 가능). 라이선스: https://polyhaven.com/license

## 재생성

```bash
python tools/assets/build_audio.py      # ffmpeg + numpy 필요. public/audio/ 와 manifest.json 생성
python tools/blender/textures.py        # 또는 Blender 5.3으로 실행
```
