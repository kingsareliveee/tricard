# Spec: TRICARD V4 — Learn from Basic (V1)

## Objective
Add a guided, interactive **Learn from Basic** mode to TRICARD V4 that teaches electronics from first principles to advanced IC/microcontroller circuits. Each of the 8 sequential levels:
- Immediately displays the **final working circuit** live-powered by the existing MNA solver (`src/sim/mna.ts`), defaulting to **3D WebGL** with a **2D / 3D** switch.
- Lets learners **hover** (or click/focus for touch & keyboard) any component in 3D or 2D to inspect a floating beginner-friendly explanation card: plain-English definition, role in the current level, key spec, live voltage/current/power, and polarity/formula rule.
- Walks learners through short guided steps, an interactive lab task (switch toggle, button press, resistance/light slider, or code preview), and a single quick checkpoint question.
- Enforces **sequential unlock progression**: Level 1 starts unlocked; completing Level N unlocks Level N+1. Progress persists in `localStorage` under `tricard_v4_learn_progress`.
- Adds toggleable **3D teaching elements**: copper coil inductor model, animated 3D current-flow pulses scaled to real current, hover glow ring + smooth camera focus, 3D polarity/pin badges (`+`, `−`, `A`, `K`, `C`, `B`, `E`), voltage-color wire mode, and physical fault/energy cues (LED overcurrent pulse, resistor heat tint, capacitor charge ring).

## Assumptions (Confirmed by User)
1. Use the 13 selected skills (`spec-driven-development`, `planning-and-task-breakdown`, `source-driven-development`, `context-engineering`, `api-and-interface-design`, `frontend-ui-engineering`, `incremental-implementation`, `test-driven-development`, `browser-testing-with-devtools`, `performance-optimization`, `accessibility-engineering`, `code-review-and-quality`, `verification-before-completion`).
2. Build all **8 levels** across Basics (1–3), Intermediate (4–6), and Advanced (7–8).
3. Enforce **sequential unlocking** — learners unlock the next level by completing the current one (no free-jumping to locked levels).
4. Zero new npm dependencies; reuse existing React 19.1, TypeScript 5.8, Vite 6.3, Three.js 0.177, `lucide-react`, and Node 24's built-in test runner (`node --test`).

## Tech Stack
- React `^19.1.0`, React DOM `^19.1.0`
- TypeScript `~5.8.3` (strict mode, bundler resolution)
- Vite `^6.3.5`
- Three.js `^0.177.0`
- `lucide-react` `^0.511.0`
- Node `v24.14.0` (built-in test runner for pure logic/MNA verification)

## Commands
- Dev server: `npm run dev`
- Type-check & build: `npm run build` (`tsc -b && vite build`)
- Preview production build: `npm run preview`
- Focused unit/circuit tests: `node --test tests/learn.test.mjs`

## Project Structure
- `src/types/learn.ts` — Discriminated union contracts for levels, guided steps, checkpoints, hover guides, and progress state.
- `src/data/componentGuides.ts` — Beginner-friendly component explanations, formulas, and polarity notes (supplements `COMP_MAP[type].datasheet`).
- `src/data/learnLevels.ts` — All 8 curriculum circuits (valid grid layouts verified against `mna.ts`), guided steps, interactive controls, and checkpoints.
- `src/utils/learnProgress.ts` — Pure sequential unlock, completion, and safe `localStorage` persistence helpers.
- `src/components/ComponentTooltip.tsx` — Accessible floating/pinned component learning card (`role="tooltip"` / pinned region, live solver readings, Escape to dismiss).
- `src/components/LearnPage.tsx` — Lazy-loaded Learn from Basic workspace (level bar with lock states, 3D/2D canvas, overlay toggles, guided steps, interactive lab controls, checkpoint quiz, and Open in Simulator handoff).
- `src/components/Viewport3D.tsx` — Additive optional props for hover picking, current-flow pulses, voltage-colored wires, polarity badges, and smooth camera focus.
- `src/components/Viewport2D.tsx` — Additive optional `onHoverComp` prop for 2D component hover cards.
- `src/three/models.ts` — Dedicated 3D wire-wound copper inductor coil + capacitor charge ring + resistor heat tint + LED overcurrent pulse cues.
- `src/App.tsx`, `src/components/HomePage.tsx`, `src/components/SimulatorIDE.tsx` — Navigation entry points for Learn from Basic.
- `src/styles/theme.css` — Scoped `.learn-*` styles using existing TRICARD CSS custom properties.
- `tests/learn.test.mjs` — Tests for sequential unlock logic, persistence edge cases, and real MNA simulation health for all 8 levels.

## Code Style
- Strict TypeScript, functional React components with hooks, explicit optional prop additions (zero breaking changes to existing `Viewport2D`/`Viewport3D` callers).
- Reuse existing CSS variables (`--bg`, `--panel`, `--border`, `--accent`, `--ok`, `--warn`, `--err`, `--font`, `--mono`) and `React.lazy` + `<Suspense>` splitting matching `App.tsx`.
- Keep new components focused and readable; put pure logic in `src/utils/` and data in `src/data/`.

```ts
// Example: additive contract matching api-and-interface-design
export function isLevelUnlocked(
  levelIndex: number,
  completedIds: ReadonlySet<string>,
  levels: readonly LearnLevel[]
): boolean {
  if (levelIndex === 0) return true;
  const prev = levels[levelIndex - 1];
  return prev !== undefined && completedIds.has(prev.id);
}
```

## Testing Strategy
- Unit tests (`tests/learn.test.mjs`) run via Node 24 (`node --test`) verifying:
  - Sequential unlocking rules (Level 1 unlocked, Level N requires Level N-1 completed, corrupted `localStorage` fallback).
  - Real `solveCircuitStep` MNA outputs across all 8 level circuits (no NaN/Infinity, power rails live, expected active outputs, interactive state changes such as switch off, resistor lowered below 80 Ω triggers overload warning, LDR lux shifts divider voltage, LM358 swings output, 555/counter advances, Arduino D13 blinks).
  - Complete guide coverage: every non-breadboard component used in Levels 1–8 has a `ComponentGuide` entry and valid `COMP_MAP` type.
- Runtime verification in real Chrome via `browser` subagent: check 3D WebGL render, hover tooltip, pinning, sequential lock enforcement, overlay toggles, 2D switch, keyboard navigation, responsive layout, and clean console (zero errors/warnings).

## Boundaries
- **Always:** Keep main Homepage and Simulator IDE behavior unchanged; dispose Three.js geometries/materials on cleanup; support keyboard & click alongside hover; validate persisted JSON from `localStorage`; run `npm run build` and `node --test`.
- **Ask first:** Adding any npm dependencies, modifying `netlify.toml`, or altering core `mna.ts` solver equations.
- **Never:** Edit unrelated pre-existing bugs (e.g., stray `a` token in `theme.css`), delete user templates, bypass sequential lock rules, or skip verification.

## Success Criteria
1. "Learn from Basic" is reachable from Homepage navbar and Simulator header, lazy-loaded in its own Vite chunk.
2. All 8 levels load their finished circuit live in 3D (with 2D toggle) and pass real MNA simulation assertions in `tests/learn.test.mjs`.
3. Hovering any part in 3D or 2D displays accurate beginner info + live solver readings; clicking/focusing pins it; `Escape` dismisses it.
4. Locked levels cannot be opened until the previous level is completed; completing Level N unlocks Level N+1 and persists across page reloads.
5. 3D teaching overlays (Current Flow, Voltage Colors, Polarity Tags, 3D Copper Inductor, Fault/Charge cues, Focus Camera) toggle cleanly with zero WebGL leaks.
6. Zero TypeScript errors, clean `npm run build`, passing `tests/learn.test.mjs`, and clean browser console during interactive verification.

## Out of Scope (Deferred)
- User accounts / cloud-synced learning progress (V2 — currently `localStorage` only).
- Free-form breadboard wiring grading inside Learn mode (V2 — learners remix circuits via "Open in Simulator").
- Full AC impedance/transient inductive kickback differential solver inside `mna.ts` (V2 — Level 6 honestly explains that the solver models DC winding resistance plus visual magnetic energy/flyback theory).
- Audio narration / voice-over walkthroughs (V2).
