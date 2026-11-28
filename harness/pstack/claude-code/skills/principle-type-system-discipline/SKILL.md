---
name: principle-type-system-discipline
description: "Apply when designing types, reviewing a function signature, or writing code in any statically-typed language. Make illegal states unrepresentable, brand semantic primitives, parse external data at boundaries, exhaust variants, derive from authoritative schemas."
disable-model-invocation: true
---

# Type System Discipline

Read [the harness adapter](../../docs/harness/claude-code.md) once per session before you follow this skill. It defines T3 Code (Claude Code, Codex, Antigravity) tool, model, and skill conventions.

Make the compiler reject impossible states, mismatched primitives, and unhandled variants.

- **Brand semantic primitives.** If two arguments share a primitive type but mean different things, give each its own type. Validate once at creation.
- **External data is untyped until parsed.** JSON, RPC payloads, CLI args, config, environment variables, and database rows go through a parse function at the boundary that returns the typed model.
- **Derive types from authoritative schemas.** When a schema file owns a shape, derive the type from it instead of hand-rolling a parallel one.
- **Prove the rejection at compile time.** When a type encodes a domain invariant, pair valid examples with compile-fail assertions (such as `@ts-expect-error` in TypeScript or `compile_fail` doctests in Rust) so the type checker proves illegal states and transitions cannot compile. Keep types as simple as total operations allow; stop tightening before the type forces casts or hides intent.

For TypeScript syntax, see the **typescript-best-practices** skill.
