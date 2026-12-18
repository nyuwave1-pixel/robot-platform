# Higgsfield 캐릭터 17개 — 약관 검토 목록

라이선스 게이트(`tools/asset3d/policy.mjs`)가 Higgsfield 생성물을 `review` 로 분류합니다. 그래서 사람이 약관을 읽고
`approve --license-note` 로 근거를 남겨야 출시 목록(`shippable`)에 들어갑니다. 이 문서는 그 판단에 필요한 사실만 모은 것입니다.
**승인 여부는 사람이 정합니다.** Claude 는 승인하지 않습니다.

- 작성: 2026-12-18. 약관 원문은 이날 읽었습니다. 아래 인용은 짧은 원문 발췌이고, 결정 전에 원문을 다시 열어 확인하세요.
- 대상: 대장의 `status: processed`, `license.id: Higgsfield-Generated` 17개. 모두 게임에서 **이미 쓰는 중**입니다.

## 1. 약관 요약

### Higgsfield — <https://higgsfield.ai/terms> (Terms of Use Agreement, "Last updated: December 16, 2026")

| 항목 | 약관 내용 (절) | 게임 사용에 대한 뜻 |
|---|---|---|
| 소유 | 4.4 "Company does not claim ownership of any of your Inputs or Outputs, nor does it restrict your commercial use of Outputs." | 회사는 소유를 주장하지 않음. "사용자 소유"라고 명시하지는 않음 |
| 상업 사용 | 4.4 위 문장, 5.1(ii)(e) "this clause does not limit your commercial use of Outputs as described in Section 4.4" | 상업 사용 제한 없음. **플랜(무료/유료) 구분 문구 없음** |
| 해지 후 | 4.4 "Your rights in Outputs you have generated and exported survive cancellation of your subscription." | 내보낸 결과물은 구독을 끊어도 계속 사용 가능 |
| 충돌 소지 | 1.2 서비스 이용을 "solely for your own personal or internal business purposes" 로 허락 | 4.4 와 어떻게 맞물리는지 약관이 설명하지 않음 → 확인 항목 Q1 |
| 학습 사용 | 4.4 출력물을 회사 모델 학습에 쓸 수 있음(엔터프라이즈 계약 제외). 삭제하면 앞으로는 중단 | 게임 사용을 막지는 않음 |
| 공개 | 3.2 접근 범위를 고르지 않으면 "may default to its most permissive setting"; 4.3 공개 영역의 콘텐츠는 다른 사용자가 보고 쓸 수 있음 | 생성물이 공개 상태였는지 확인 필요 → Q3 |
| 독점성 | 4.4 "does not guarantee the uniqueness, originality, or exclusivity of any Output" | 비슷한 결과가 다른 사람에게 나올 수 있음 |
| 권리 확인 | 13.2 "You are solely responsible for conducting any necessary rights clearances before using, distributing, or publishing any Output." | 초상·상표 확인은 우리 책임 → Q4 |
| 초상 | 4.2(b) 사람을 담은 입력은 "all necessary rights, releases, and consents" 를 갖췄다고 보증 | 레퍼런스 이미지가 실존 인물이면 동의 필요 → Q4 |
| 협력 모델 | 8 일부 모델은 외부 제공자 것이고 "where those policies are more restrictive, the more restrictive terms govern" | 3D 변환에 쓴 **Meshy** 와 콘셉트에 쓴 **GPT Image** 의 조건도 봐야 함 → Q2 |
| AI 표시 | 5.5 법이 요구하면 AI 생성물임을 표시 | 게임을 내는 나라의 표시 의무는 별도 확인 |
| 금지 | 5.2(iv) 출력물로 AI 모델 학습 금지 | 게임 사용과 무관 |

- `https://higgsfield.ai/terms-of-service` 는 404 였습니다. 16.6~19절(분쟁·준거법)은 원문 대조를 못 했습니다.
- 약관은 생성일(2026-11-21, 11-29) **이후인 12-16** 에 개정됐습니다. 생성 당시 판을 확인할 수 없으면, 현재 판 기준이라고 노트에 적으세요.

### Meshy — <https://www.meshy.ai/terms-of-use> ("Last Updated: December 4, 2026"), <https://www.meshy.ai/pricing>

17개 모두 Higgsfield 안에서 **Meshy 이미지→3D**(soldier: `image_to_3d`, BEAUTY LIFE: Meshy 7)로 만들었습니다.

- 3.2 무료 플랜: "Meshy owns all right, title, and interest … in and to the Customer Output", 무료 사용자에게 CC BY 4.0(크레딧 필요)으로 제공.
- 3.2 유료 플랜: "such customers on a paid Meshy plan own their Customer Output", 비공개 선택 가능.
- 2.7 외부 제품은 그 제품의 약관을 따름. **Higgsfield 를 거쳐 만든 경우 어느 쪽 계정·플랜으로 보는지는 두 약관 모두 말하지 않습니다.** → Q2
- 2.9 비엔터프라이즈 콘텐츠는 학습에 쓰일 수 있음(support@meshy.ai 로 거부 가능).

## 2. 사람이 답할 질문

| # | 질문 | 어디서 확인 |
|---|---|---|
| Q1 | 생성에 쓴 Higgsfield 계정이 회사(유니앤코어) 사업에 쓰는 유료 계정이었나? 1.2 "internal business purposes" 와 4.4 상업 사용을 어떻게 볼 것인가 | Higgsfield 계정 → 구독/결제 내역(생성일 2026-11-21, 11-29 기준) |
| Q2 | Meshy 결과물을 Higgsfield 경유로 받은 경우 Meshy 무료 조건(CC BY, Meshy 소유)이 적용되는가, Higgsfield 유료 조건이 적용되는가 | Higgsfield 지원팀 또는 Meshy 지원팀에 서면 문의(답을 저장) |
| Q3 | 생성물이 Higgsfield 에서 공개(커뮤니티) 상태였나? 공개였다면 비공개로 바꿀 것인가 | Higgsfield 계정 → 각 생성 job 의 공개 설정 |
| Q4 | 레퍼런스로 실존 인물 사진을 썼나? 썼다면 그 사람의 동의가 있는가 (특히 아래 ⚠ 표시 6개) | 개발자가 준 레퍼런스 원본 확인 |
| Q5 | 특정 상표·로고·실존 군복 표식이 들어갔나 | 미리보기 `asset-library/previews/<ID>.png` 와 게임 화면 |

## 3. 에셋별 목록

문의 초안: [HIGGSFIELD_LICENSE_INQUIRY.md](HIGGSFIELD_LICENSE_INQUIRY.md).

생성 기록 출처: `apps/special-soldier/docs/ASSET_LICENSES.md`, main 의 `apps/mediderma-lounge/docs/ASSET_LICENSES.md`.

### SPECIAL SOLDIER — 7개 (대장: "Ultra 플랜 계정", 상태 "약관 확인 필요")

경로: Higgsfield `gpt_image_2_6` 콘셉트 → `image_to_3d`(Meshy) → `tools/blender/hf_soldier.py`. 생성 2026-11-21. 레퍼런스 사진 없이 글로 디자인했습니다.

| ID | 이름 | 콘셉트 job / 3D job | 파일 | 미리보기 |
|---|---|---|---|---|
| BP-CHR-000001 | 분대원 | aeeef013… / 415c12a2… | `apps/special-soldier/src/assets/soldier_hf.glb` | `asset-library/previews/BP-CHR-000001.png` |
| BP-CHR-000002 | guard | f9202465… / d0a514d6… | `soldier_hf_guard.glb` | `BP-CHR-000002.png` |
| BP-CHR-000003 | assault | 1a685daa… / 0c87af01… | `soldier_hf_assault.glb` | `BP-CHR-000003.png` |
| BP-CHR-000004 | sniper | 02a2b7c9… / 34d415f6… | `soldier_hf_sniper.glb` | `BP-CHR-000004.png` |
| BP-CHR-000005 | heavy | dcb85696… / a12c8a85… | `soldier_hf_heavy.glb` | `BP-CHR-000005.png` |
| BP-CHR-000006 | elite | b4ea056a… / c0aba894… | `soldier_hf_elite.glb` | `BP-CHR-000006.png` |
| BP-CHR-000007 | boss | 689a7102… / c12b532c… | `soldier_hf_boss.glb` | `BP-CHR-000007.png` |

### BEAUTY LIFE — 10개 (대장: "유료 플랜 · 상업 사용 가능, 서비스 약관 따름")

경로: Higgsfield GPT Image 2.6 콘셉트 → Meshy 7 이미지→3D·자동 리깅·동작 → `tools/blender/build_signature.py`.
⚠ = 개발자가 준 **레퍼런스 이미지**를 보고 다시 그린 캐릭터(대장: "레퍼런스 원본은 업로드되지 않아 설명으로 재현"). Q4 를 꼭 확인하세요.

| ID | 이름 | 생성일 | 레퍼런스 | 미리보기 |
|---|---|---|---|---|
| BP-CHR-000027 | guest_casual | 2026-11-29 | ⚠ | `asset-library/previews/BP-CHR-000027.png` |
| BP-CHR-000028 | guest_coral | 2026-11-21 | 없음(직접 디자인) | `BP-CHR-000028.png` |
| BP-CHR-000029 | guest_elder | 2026-11-29 | ⚠ | `BP-CHR-000029.png` |
| BP-CHR-000030 | guest_gentle | 2026-11-21 | 없음(직접 디자인) | `BP-CHR-000030.png` |
| BP-CHR-000031 | guest_lavender | 2026-11-21 | 없음(직접 디자인) | `BP-CHR-000031.png` |
| BP-CHR-000032 | guest_mint | 2026-11-21 | 없음(직접 디자인) | `BP-CHR-000032.png` |
| BP-CHR-000033 | guest_office | 2026-11-29 | ⚠ | `BP-CHR-000033.png` |
| BP-CHR-000034 | guest_resort | 2026-11-29 | ⚠ | `BP-CHR-000034.png` |
| BP-CHR-000035 | guest_street | 2026-11-29 | ⚠ | `BP-CHR-000035.png` |
| BP-CHR-000038 | signature (메인 캐릭터) | 2026-11-29 | ⚠ 개발자 콘셉트 이미지 | `BP-CHR-000038.png` |

## 4. 결정 후 명령 (사람이 실행)

승인할 에셋만, 확인한 사실을 노트에 적어 실행합니다. 노트 예(사실에 맞게 고치세요):

```
node tools/asset3d/cli.mjs approve BP-CHR-000001 --by <이름> --license-note "Higgsfield Terms 2026-12-16 §4.4 commercial use; account <플랜> at generation 2026-11-21; job not public; Meshy-via-Higgsfield answer <날짜/출처>; no real person or trademark"
```

모든 승인 뒤에:

```
node tools/asset3d/cli.mjs catalog
node tools/asset3d/cli.mjs credits --write
node tools/asset3d/cli.mjs validate
```

- 승인하지 않기로 하면: 상태를 그대로 두거나 `rejected` 로 바꾸고, 게임에서 쓸 대체 모델을 정합니다(이미 게임에서 쓰는 중이므로 출시 전 결정 필요).
- 이 17개 파일은 게임 폴더에 있어 `fetch` 가 필요 없습니다. 게임 브랜치 체크아웃에서 실행하세요.
- `approve` 는 게임 파일을 옮기지 않고 `asset-library/AssetSource/Approved/<ID>/` 로 **복사**해 커밋 대상에 넣습니다(17개 모두 승인 시 약 17.8 MB 증가).

## 5. 함께 남은 격리 에셋 (Higgsfield 아님, 참고)

| ID | 이름 | 막힌 이유 |
|---|---|---|
| BP-CHR-000021 | Cesium Man | 텍스처에 Cesium 로고(상표) — 상업 게임 불가 |
| BP-ITM-000001 | 상점 3D 트로피(금) | 출처 확인(2026-12-18): 파일 안에 "3DJ parametric CAD (3dj.app)", "Made with 3dj.app (Neural Deep Network Ltd)", 포털 CHANGELOG 2026-12-01. 하지만 3dj.app 약관(2026-11-22)에 결과물 소유·상업 사용 조항이 없음 → Neural Deep Network Ltd 에 서면 문의 또는 Blender 로 다시 만들기 |
| BP-ITM-000002 | 상점 3D 트로피(네온) | 위와 같음 |
| BP-PRP-000068 | BEAUTY LIFE sofa_2 | ~~출처 증명 필요~~ 2026-12-18 증명 찾음: `apps/mediderma-lounge/tools/blender/build_assets.py` 의 `sofa(2)`(커밋 82581f25), `LICENSE_AUDIT.md` "자체 제작" — sofa_1·3 과 같은 근거. 이제 `processed`, 사람의 `approve` 대기 |
