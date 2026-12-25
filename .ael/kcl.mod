[package]
name = "sound_adv"
edition = "v0.13.3"
version = "0.1.0"

[dependencies]
ael = { path = ".gen/ael" }
packs = { path = ".gen/packs" }

[ael]
ignore = ["spikes/**", "apps/**", "tools/**", "packages/recognition-engines/harness/**", "vitest.bench.config.ts", "vitest.config.ts"]
