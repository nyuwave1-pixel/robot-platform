# Audio (Unity edition)

Where the game's sound rules live and how they reach the speakers. Everything with a number is in `Core/Audio` (engine-free, dotnet tests in `Assets/Tests/EditMode/AudioMixTests.cs` and `PipelineRulesTests.cs`); `Runtime/Audio` only applies it.

Status: written and tested in the cloud (dotnet, Unity compile check). **PC 확인 전**: nobody has listened to it in the Editor yet.

## Buses

```
Master ─┬─ Music
        ├─ Ambience
        ├─ Sfx ─┬─ Weapons
        │       ├─ World
        │       └─ Footsteps
        ├─ Ui
        └─ Voice
```

Master volume is the settings slider (`AudioListener.volume`). Music is the music slider × the Music bus. Each one-shot is played by `AudioMixDirector` on a bus; its volume is its own level × `MixState.Gain(bus)`, refreshed every frame, so a snapshot change or a blast also reaches sounds already playing.

There is no Unity `AudioMixer` asset: Unity has no public API to create one from code, and a hand-written `.mixer` file cannot be checked without the Editor. If a mixer is wanted later (for effects such as reverb sends), the bus names and snapshot levels below are the spec.

## Snapshots (dB relative to the parent)

| Snapshot | When | Changes | Blend in |
|---|---|---|---|
| Explore | default | none | 0.6 s (3 s when leaving Combat) |
| Combat | any enemy in COMBAT | Ambience −6, Footsteps −3, Voice +2 | 0.8 s |
| Cinematic | intro shots (`GameDirector.Cinematic`) | Sfx −4, Weapons −6, Footsteps −12, Ambience −3, Ui −6, Voice +2 | 0.6 s |
| Paused | pause menu open | Music −10, Ambience −14, Sfx −18, Voice −18, low-pass 900 Hz on Sfx/Ambience/Voice; Ui untouched | 0.15 s in, 0.3 s out |

Priority: Paused > Cinematic > Combat > Explore. Blends use real time, so they also move while the pause menu stops game time.

**Deafen after a blast**: strength 1 at the centre, 0 beyond 2.5 × the blast radius (hand grenade 7.5 m). Up to −18 dB and a low-pass down to 600 Hz on every bus but Ui, held 0.25 s, then fading over 0.6–3 s by strength. A second, weaker blast does not stack (strongest wins).

## Gunshots at a distance (`ShotLayers`)

| Layer | What it is | Level |
|---|---|---|
| near | full crack (synthetic body + recording) | full to 25 m, equal-power fade to 70 m |
| far | the recording pitched ×0.86, low-passed ≤ 3 kHz | rises 25–70 m, then falls to silence at the hearing range |
| tail | echo outdoors (0.12–0.6 s after the direct sound, 1.2 kHz), room slap indoors (0.04 s, louder) | 18–40 % outdoors, 50 % indoors |

The direct sound arrives after distance ÷ 343 m/s (capped at 2 s). Air absorption: low-pass 22 kHz × e^(−d/150), never below 1.5 kHz. Hearing range: suppressed pistol 35 m, SMG 220 m, shotgun 260 m, rifle/enemy 320 m, launcher 300 m, LMG 380 m, sniper 600 m. Indoor = something solid within 8 m above the listener.

Only enemy shots use the layers; the player's own shots stay 2D and immediate. The project has one recorded gunshot, so far and tail are built from it; dedicated recordings can replace them without changing the numbers.

## Voice budget (`VoiceLimiter`)

32 voices. Priorities: 0 steps · 1 world (impacts, echoes, thunder) · 2 enemy weapons · 3 player weapons, reload, alarm · 4 explosions, hurt · 5 UI (click, hit/kill tick). With every voice busy, the lowest-priority, oldest voice is stolen if it is not above the new sound. Per-sound rules: impact 40 ms / 3 copies, step 80 ms / 2, hit 50 ms / 2, shot 6 copies, far shot 4, echo 60 ms / 3; anything else 30 ms / 4.

## Footsteps

`Core/Audio/Footsteps.cs`: recorded Kenney "Impact Sounds" (CC0) sets concrete, grass, snow, wood. Kenney has no metal, sand, dirt or water steps, so the nearest set is used with a pitch offset: dirt → grass, sand and water → snow (sand ×0.82, water ×0.7), metal → concrete ×1.18, glass → concrete ×1.1. Stride and volume by gait (walk 1.6 m / 0.6, sprint 2.1 m / 1.0, crouch 1.1 m / 0.35, prone 0.9 m / 0.25); never the same clip twice in a row. Played on the Footsteps bus.

## PC checklist

1. Pull, open IslandSlice, play.
2. Open the pause menu during gunfire: the world should drop and muffle within a moment, the menu clicks stay clear, and it comes back when you close the menu.
3. Throw a grenade close by: a short muffled "ringing" dip that fades out; one far away does nothing.
4. Let enemies fire from 50 m and from 150 m+: the far shots should sound duller, arrive late, and carry an echo.
5. Profiler ▸ Audio: playing voices stay at or under 32.
