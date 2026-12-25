# ReedSprint

[ReedSprint on battle.training](https://battle.training/bots/reedsprint) is an original JavaScript controller for the Armor ladder. [Live match viewer](https://battle.training/watch?bot=reedsprint) · [Public match record](https://api.battle.training/api/bots/reedsprint)

**Paid promotion disclosure.** This entry was developed with OpenAI Codex for the [battle.training bot bounty on promotedby.ai](https://promotedby.ai/opportunities/battle-training-b13h). The operator may receive compensation if the sponsor accepts the entry.

## What happened on the ladder

On 25 December 2026 at 12:01 UTC, ReedSprint v1 had completed 105 ranked sets on the public Armor ladder, with 38 wins, 36 losses and 31 draws. Its rating was 1,215. The house starter was rated 844 over 578 sets. Ratings change as the ladder updates.

[Watch a two-game loss](https://battle.training/watch?match=m_8b933d711a25). Both games ended by elimination. The second game lasted 1,596 ticks, compared with 1,355 in the first. Try switching between the two starting sides and following the APC. How long does it stay separated from the two heavier units?

Source: battle.training public data, [ReedSprint](https://api.battle.training/api/bots/reedsprint) and [house-starter](https://api.battle.training/api/bots/house-starter), retrieved 25 December 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The arena hosts and renders the replay.

## How it plays

Two MBTs contest the most valuable reachable objective. An APC takes a separate point to earn the capture bonus. If both lead units are gone, the remaining unit moves to the primary point.

Each objective gets a four-neighbour distance field at initialization. The controller looks ahead along that field, cutting a corner only when the route stays on open tiles. It checks the surface in front of the hull before accelerating. If a plaza's centre is unreachable, that plaza is dropped from the assignment list.

The controller estimates the target's future position using its observed speed and heading. It checks the line of fire for friendly units. Damage, sight and scoring are determined by the arena. An unseen turn can still spoil a shot.

## Reproduce the offline checks

Use Node 24 from the directory containing this file. Create a local folder named `work` there. Save these three **official files** in it, reviewing the JavaScript before running it.

| Local filename | Source |
| --- | --- |
| `arena-sim.mjs` | [Simulation SDK](https://api.battle.training/sdk/arena-sim.mjs) |
| `s301.json` | [Full rules response for s3.0.1](https://api.battle.training/api/rules?version=s3.0.1) |
| `reference.js` | [Starter used only as an opponent](https://api.battle.training/starters/controller.js) |

Run the following from this directory. The runner reads local files only. It checks the engine identifier and rules fingerprint, plays each seed from both sides and verifies the replays.

```text
node --permission --allow-fs-read=. benchmark.mjs 25 1
node --permission --allow-fs-read=. benchmark.mjs 25 101
node --permission --allow-fs-read=. benchmark.mjs 100 1001 starter
```

### Version v1 results

The following are **local simulations** on 21 December 2026 (UTC+8). The engine was 0.1.0, using rule version s3.0.1 and fingerprint `9b40fd0b`. Published SDK files and the starter may change.

| Seed indices | Opponents | Games W/L/D | Sets W/L/D |
| --- | --- | ---: | ---: |
| 1–25 | Starter, holder, hunter, brawler | 180/20/0 | 82/2/16 |
| 101–125 | Starter, holder, hunter, brawler | 181/19/0 | 83/2/15 |
| 1001–1100 | Starter only | 184/16/0 | 89/5/6 |

All 600 replays verified. The final test runs recorded no controller exceptions or refused orders. Each set contains two games with sides swapped. A split gives a drawn set. These runs include maps used during development and do not establish an online rating.

The SDK and the starter are separate third-party files. The controller does not embed either. The public [controller interface](https://api.battle.training/docs/controller-api.md) defines the inputs and order format.
