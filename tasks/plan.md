# Implementation Plan: TRICARD V4 — Learn from Basic

Source spec: [SPEC.md](../SPEC.md)

## Overview
Add a lazy-loaded **Learn from Basic** workspace with 8 sequentially unlocked circuit-theory levels (Basics → Intermediate → Advanced), hover-and-pin component learning cards in both 3D and 2D, and toggleable 3D teaching overlays (copper coil inductor, animated current-flow pulses, voltage-colored wires, polarity badges, camera focus, and fault/charge cues).

## Architecture Decisions
- **Reuse existing simulation & viewports:** Mount `Viewport3D` and `Viewport2D` inside `LearnPage` with strictly optional additive props (`onHoverComp`, `showCurrentFlow`, `showVoltageColors`, `showPolarityBadges`, `focusCompId`, `hoveredId`) so the Homepage and Simulator IDE remain 100% untouched.
- **Data-driven curriculum:** Separate `src/types/learn.ts` (contracts), `src/data/componentGuides.ts` (plain-English definitions keyed by component `type`), `src/data/learnLevels.ts` (8 real circuits + guided steps + checkpoints + interactive controls), and `src/utils/learnProgress.ts` (pure unlock & storage helpers).
- **Honest physics:** Every circuit uses TRICARD's real `mna.ts` solver. Where `mna.ts` uses a simplified model (e.g., `inductor` modeled as DCR), the guide clearly explains both the real-world coil physics and what the live simulator computes.
- **Zero new dependencies:** Use native Node 24 test runner (`node --test`) + Vite bundling of a tiny test entry or direct TS execution to verify all 8 circuits through `mna.ts`.
- **Bundle & FPS discipline:** Lazy-load `LearnPage` in `App.tsx`, throttle 3D hover raycasting (~40 ms / pointermove), reuse sphere geometry & material pools for current-flow pulses, pause rAF when hidden, and dispose geometries/materials on unmount.

## Task List

### Phase 1: Foundation & Contracts
- [x] Task 1: Spec, plan, and task list (`SPEC.md`, `tasks/plan.md`, `tasks/todo.md`)
- [ ] Task 2: Define learn types, sequential progress helpers, and TDD test harness
- [ ] Task 3: Author component learning guides and all 8 circuit-theory levels

### Checkpoint: Foundation
- [ ] `node --test tests/learn.test.mjs` passes all progress, guide coverage, and 8-level MNA simulation tests

### Phase 2: 3D Teaching Elements & Hover Cards
- [ ] Task 4: Upgrade `models.ts` (3D copper inductor coil, capacitor charge ring, resistor heat tint, LED overload pulse)
- [ ] Task 5: Upgrade `Viewport3D.tsx` & `Viewport2D.tsx` (hover raycasting, current-flow pulses, voltage-colored wires, polarity badges, smooth camera focus)
- [ ] Task 6: Build accessible `ComponentTooltip.tsx` card (hover + click/keyboard pin + Escape + live readings)

### Checkpoint: 3D & Hover
- [ ] `npm run build` succeeds with zero TypeScript errors

### Phase 3: Learn from Basic UI, Routing & Styling
- [ ] Task 7: Build `LearnPage.tsx` (level bar with lock states, guided panel, interactive controls, checkpoint quiz, mini RC/555 live scope, Open in Simulator)
- [ ] Task 8: Wire navigation in `App.tsx`, `HomePage.tsx`, `SimulatorIDE.tsx`, and scoped styles in `src/styles/theme.css`

### Checkpoint: Complete Feature
- [ ] `node --test tests/learn.test.mjs` and `npm run build` pass

### Phase 4: Audits & Runtime Verification
- [ ] Task 9: Code, performance, and accessibility review & fixes
- [ ] Task 10: Real browser verification via `browser` subagent (hover, pin, locks, overlays, 2D/3D toggle, responsive layout, clean console) and final build check

## Risks and Mitigations
| Risk | Impact | Mitigation |
|------|--------|------------|
| Component pin collides with breadboard terminal strip hole | High | Place off-board or verify exact strip connections with real `solveCircuitStep` assertions for all 8 levels |
| `pointermove` raycasting lags on complex scenes (Level 8) | Med | Throttle raycasting to ~40 ms, raycast only component groups (skip helper grids/rings/pulses), skip during orbit drag |
| Three.js memory leak when switching levels/overlays | Med | Dispose old TubeGeometry, Line/Sprite textures, and shared pool geometries/materials on unmount and updates |
| Hover-only tooltips fail touch/keyboard users | Med | Support clicking a part to pin its card, a keyboard-navigable "Parts in this circuit" chip bar, and `Escape` to dismiss |
| Node 24 importing `.ts` with extensionless imports | Med | Bundle test target via `esbuild` (already installed in Vite's `node_modules`) into a temp file inside `node_modules/.cache/` before running `node --test` |
