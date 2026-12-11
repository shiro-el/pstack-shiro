---
name: deslop
description: Remove AI-generated code slop and clean up code style
---

# Remove AI code slop

Check the diff against main and remove AI-generated slop introduced in the branch.

## Focus Areas

- Extra comments that are unnecessary or inconsistent with local style
- Defensive checks or try/catch blocks that are abnormal for trusted code paths
- Casts to `any` used only to bypass type issues
- Deeply nested code that should be simplified with early returns
- Other patterns inconsistent with the file and surrounding codebase

### UI

When the diff touches UI code, remove these patterns:

- **Context leakage in copy and headers.** Cut UI text that exposes internal architecture, build tools, database field names, server queue states, or prompt instructions. Keep only copy about the user's task.
- **Pulsing badges and fake telemetry.** Remove decorative status pills such as `ACTIVE`, `VERIFIED`, `LIVE`, `SYNCED`, or `SYSTEM READY` on normal or perpetual states. Keep badges only for exceptional state changes such as `DISCONNECTED`, `ERROR`, or `SYNCING`, and animate a badge only for an in-flight background process.
- **Fingernail cards and card inception.** Remove curved notches or colored pill tabs sticking out of card tops. Flatten nested bordered cards inside uniform grids, and separate content with spacing, dividers, or typographic hierarchy instead.

## Guardrails

- Keep behavior unchanged unless fixing a clear bug.
- Prefer minimal, focused edits over broad rewrites.
- Keep the final summary concise (1-3 sentences).
