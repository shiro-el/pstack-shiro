---
name: principle-attack-the-premise
description: "Apply when two or more fixes that share one premise have failed the same gate, or when a proposed solution assumes a constraint that an upstream change may remove. Write the premise down and test it directly before building on it."
disable-model-invocation: true
---

# Attack the Premise

When two or more fixes that share one premise have failed the same gate, suspect the premise, not the fixes.

- Write the premise down: the one sentence every failed fix assumed.
- Test it before the next fix. Find an observation that would come out differently if the premise were false, and make it. Look at how the failures are distributed, not only at how large they are.
- If the evidence contradicts the premise, look for what the failures share that it did not predict. If one part always lands on the losing side, change what puts it there instead of adding a mechanism that cleans up after it.

Do not start the next fix before the premise is written down and tested.

Apply the same check before building when a request proposes a workaround for a symptom, such as adding a cache, a guard, or extra config to absorb an upstream flaw. Separate the desired outcome from the proposed implementation, write down the assumption that makes the workaround seem necessary, and test whether an upstream change or an inverted flow removes the problem instead. When a spec or ticket already settled the direction, reopen it only with evidence that contradicts it.
