# Higgsfield · Meshy 문의 초안

[HIGGSFIELD_LICENSE_REVIEW.md](HIGGSFIELD_LICENSE_REVIEW.md) 의 Q1~Q3 에 회사의 서면 답을 받기 위한 초안입니다.
보내는 사람은 계정 주인입니다. `< >` 부분은 계정 화면을 보고 채우세요. 계정 이메일, 결제 정보, 전체 job ID 는 이 문서에 적지 않았습니다.
답을 받으면 원문을 저장하고(PDF 또는 캡처), 저장 위치와 날짜를 `approve --license-note` 에 적습니다.

- **Meshy**: support@meshy.ai. 약관 2.9절에 적힌 주소입니다.
- **Higgsfield**: 약관 페이지에 지원 주소가 확인되지 않았습니다. 사이트 하단의 Help/Contact 또는 계정 안의 지원 메뉴를 쓰세요.

---

## 1. Higgsfield 에 보낼 글

**Subject:** Commercial use of Higgsfield outputs (incl. Meshy image-to-3D) as characters in a commercial game

Hello Higgsfield team,

We are a game studio. We made 17 game characters in our Higgsfield account, `<account name / workspace>`, on 2026-11-21 and 2026-11-29. That account was on the `<plan name>` plan at the time. Each character started as a concept image made with GPT Image 2.6 inside Higgsfield. The image was then turned into a 3D model with Meshy (image-to-3D, plus Meshy 7 auto-rigging and animations for some characters), also inside Higgsfield. We downloaded the models, edited them in Blender and use them in games that we sell and run as a paid online service.

Before we ship, we would like your written confirmation of the following, based on your Terms of Use (last updated 2026-12-16):

1. **Commercial use.** Section 4.4 says you do not restrict commercial use of Outputs. Section 1.2 grants access "solely for your own personal or internal business purposes". Can we use these Outputs, including the 3D models, as characters in a commercial game that we sell to players? Is there any plan requirement for this, and did our plan at the time of generation meet it?
2. **Partner models.** Section 8 says that a third-party provider's more restrictive terms govern. Meshy's own terms (section 3.2) say that on a free Meshy plan Meshy owns the output and licenses it under CC BY 4.0, while paid Meshy customers own their output. When Meshy is used through a paid Higgsfield account, which terms govern the output? Do we own it, or is a CC BY 4.0 credit to Meshy required? The same question applies to the GPT Image 2.6 concept images.
3. **Visibility.** Were these generations visible to other users (public or community)? How can we make sure they are private? Example jobs: `<3D job id 1>`, `<3D job id 2>`.
4. **Terms version.** The models were made before the 2026-12-16 update. Do the rights in Section 4.4 apply in the same way to Outputs generated under the earlier version?

Thank you. A short written answer we can keep on file would be enough.

`<name>`, `<company>`

---

## 2. Meshy 에 보낼 글

**Subject:** Ownership of Meshy image-to-3D outputs generated through Higgsfield (paid account)

Hello Meshy team,

We made 3D character models with Meshy image-to-3D (and Meshy 7 auto-rigging and animation). We did not use a Meshy account directly. We used the Meshy integration inside Higgsfield (higgsfield.ai), on a paid Higgsfield account, on 2026-11-21 and 2026-11-29. We use these models as characters in commercial games.

Your Terms of Service (last updated 2026-12-04) say in section 3.2 that free-plan outputs are owned by Meshy and licensed under CC BY 4.0, while paid customers own their output. Section 2.7 also covers third-party products.

1. For outputs generated through a third-party platform such as Higgsfield, which rule applies: Meshy's free-plan rule (Meshy owns, CC BY 4.0 with credit) or the paid-customer rule (we own)? Or does the platform's agreement with Meshy decide?
2. If CC BY 4.0 applies, what credit text do you want us to show? For example, "3D models generated with Meshy (meshy.ai), CC BY 4.0".
3. Were these outputs published to the Meshy community, or made available under CC0 under section 3.3?
4. Are these outputs used for training under section 2.9? If so, how do we opt out?

A short written answer we can keep on file would be enough. Thank you.

`<name>`, `<company>`

---

## 답에 따라 할 일

| 답 | 할 일 |
|---|---|
| 둘 다 "상업 사용 가능, 소유 = 우리" | 답 저장 → Q4(레퍼런스 초상)·Q5(상표) 확인 → `approve --license-note "<답 날짜·저장 위치>"` |
| Meshy CC BY 4.0 적용(크레딧 필요) | 대장 `license.credit` 에 Meshy 크레딧을 적고 승인. `credits --write` 로 CREDITS.md 에 반영 |
| 상업 사용 불가 또는 답 없음 | 승인하지 않음. 해당 게임의 대체 캐릭터(자체 Blender 모델 또는 유료 Tripo API)를 정함. 게임에서 쓰는 중이므로 출시 전 결정 |
