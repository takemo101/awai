import ael
import ael.impl
import ael.ref

# 試用（SAD-005）。範囲は packages/ の src。評価の基準：docs/development.md の ael の節。
# 文書側（docs/architecture.md）には、全体像だけを書き、コードに結びつく境界は、ここに書く。

ael.Component("acoustics") {
    runtime = "in_process_typescript_library"
    title = "Acoustics core"
    statement = "Synthesizes stereo impulse responses and room metrics from 2D walls and materials, deterministically per seed, without browser or Node dependencies."
    forbids = [
        ael.Forbid(ref.component("browser_stack")) {
            per = [ref.decision("dom_free_core")]
            reason = "The core runs unchanged in workers, tests and Electron, so it must not import UI, rendering, state-machine or recognizer packages."
        }
    ]
    preserves = [ref.invariant("seeded_determinism")]
}

ael.Component("recognition") {
    runtime = "in_process_typescript_library"
    title = "Recognition contract"
    statement = "Defines the CommandRecognizer contract, option matching and the conformance harness that every recognizer engine must pass, independent of any engine library."
    forbids = [
        ael.Forbid(ref.component("browser_stack")) {
            reason = "Engines (Vosk, sherpa-onnx, Whisper) live in a separate package behind the contract, so the contract and the game never depend on one engine library."
        }
    ]
}

ael.Component("recognition_engines") {
    runtime = "in_process_typescript_library"
    title = "Recognition engines"
    statement = "Implements CommandRecognizer for Vosk and sherpa-onnx and provides utterance detection and resampling; the only package that imports engine libraries, so the contract and the game stay engine-independent."
}

ael.Component("story") {
    runtime = "in_process_typescript_library"
    title = "Story"
    statement = "Loads and validates the scenario data once at the boundary and answers what each card says, which choices it offers and which card follows, without time, audio or DOM."
    forbids = [
        ael.Forbid(ref.component("browser_stack")) {
            reason = "Story data is validated by tools and tests outside a browser, so it must not depend on UI, session runtime or recognizer packages."
        }
    ]
}

ael.Component("audio") {
    runtime = "in_process_typescript_library"
    title = "Audio"
    statement = "Owns the AudioContext graph, per-bus routes, ambience, cues, output limiter and microphone frames; it knows buses, not story roles."
}

ael.Component("runtime") {
    runtime = "in_process_typescript_library"
    title = "Session runtime"
    statement = "The single coordinator of session time: scenes, lines, choice reading, voice windows, pause and skip, driving audio and voice only through ports and rendering nothing."
}

ael.Component("visuals") {
    runtime = "in_process_typescript_library"
    title = "Ambient visuals"
    statement = "Draws ambience from audio signals the caller passes in, and never reads game state, so visuals give no gameplay advantage."
}

# 外部：コアが import してはならない、ブラウザ側の依存（packages/acoustics の package.json にも、これらはない）
ael.Component("browser_stack") {
    external = True
    title = "Browser stack"
    statement = "UI, visuals, session runtime and recognizer libraries that live in apps and other packages, never in the pure cores (acoustics, recognition, story)."
}

ael.Decision("dom_free_core") {
    title = "DOM-free acoustics core"
    statement = "The acoustics core is pure TypeScript over typed arrays, so one implementation serves workers, tests and the desktop build."
    rationale = "Tap and step impulse responses are computed off the main thread and must be testable without a browser; theory-based tests need no audio hardware."
    governs = [ref.component("acoustics")]
    rejected_alternatives = {
        steam_audio_wasm = "No official WASM build is known (unverified), which does not fit a browser-first game."
        resonance_audio = "Models only box rooms with a fixed material set, so free-form shapes and openings cannot be expressed."
        baked_impulse_responses = "Per-room recordings cannot express echoes that change with tap position and opening direction."
        panner_node_only = "HRTF panning alone does not produce reverberation shaped by room geometry and materials."
    }
}

ael.Invariant("seeded_determinism") {
    category = "consistency"
    title = "Seeded determinism"
    statement = "With the same walls, listener pose and seed, trace and renderIR return identical arrivals and impulse responses."
    scope = [ref.component("acoustics")]
}

impl.Bind(ref.component("acoustics")) {
    owns = [impl.glob("packages/acoustics/src/**")]
}

impl.Bind(ref.component("recognition")) {
    owns = [impl.glob("packages/recognition/src/**")]
}

impl.Bind(ref.component("recognition_engines")) {
    owns = [impl.glob("packages/recognition-engines/src/**")]
}

impl.Bind(ref.component("story")) {
    owns = [impl.glob("packages/story/src/**")]
}

impl.Bind(ref.component("audio")) {
    owns = [impl.glob("packages/audio/src/**")]
}

impl.Bind(ref.component("runtime")) {
    owns = [impl.glob("packages/runtime/src/**")]
}

impl.Bind(ref.component("visuals")) {
    owns = [impl.glob("packages/visuals/src/**")]
}

impl.Bind(ref.component("browser_stack")) {
    packages = ["svelte", "three", "xstate", "vosk-browser", "sherpa-onnx", "@huggingface/transformers"]
}

impl.Bind(ref.invariant("seeded_determinism")) {
    verified_by = [impl.file("packages/acoustics/test/determinism.test.ts")]
}
