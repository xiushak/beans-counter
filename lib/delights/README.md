# Beansprout delights

The accountant is decoration, never the authority on financial data or whether an operation succeeded. Keep financial success, error messages, and confirmation flows unchanged.

## Where things live

- `dialogue.ts`: scene replies and handwritten signs. Add another string or use a newline for a multiline reply. `pickLine(scene, random, previous)` supports deterministic selection and optional repetition avoidance.
- `beansprout-portrait.tsx`, `portrait/`: portrait reactions, idle sleep, petting and dramatic wake-up. Change probabilities and timings in `portrait/reactions.ts`.
- `surprise-paw.tsx`, `paws/`, `tail.module.css`: bounded bean physics, overload, elusive tail, and double trouble. Tune `paws/paw-config.ts`.
- `easter-eggs/registry.ts`: typed keyboard shortcut and menu registry. Edit shortcut names or keys here. The dashboard has one sequence listener, and the secret menu dispatches the same actions.
- `easter-eggs/`: sequence recognition, mobile menu, and effects. Effects communicate through the dashboard-local `beansprout:effect` custom event. Typed characters are never stored or transmitted.
- `contextual/`: chart inspector, review detective, and validated-receipt animations. `config/contextual.ts` holds contextual settings.
- `shared/motion.ts`: shared reduced-motion and visibility helpers. CSS also honors reduced motion.
- `public/delights/`: transparent artwork and vector illustrations.

Keep durations, thresholds, bounds and probabilities in the relevant feature configuration, not scattered around event handlers. No delight should run a permanent animation loop, intercept unrelated interactions, or require live financial data.

## Extend the portrait or shortcuts

Add a scene in `dialogue.ts`, then a named reaction in the portrait state module. Decide its priority and duration explicitly, including how it interacts with naps and pet/flop/loaf. Place artwork in `public/delights/`; don't preload rare poses unnecessarily.

Add an action and description to `easter-eggs/registry.ts`. The same registry feeds the secret menu. Add an effect consumer for its ID and deterministic tests for recognition and cleanup. Keep the sequence buffer bounded, don't respond in editing controls and dialogs, and make long effects cancellable.

On the dashboard, type `bb`, `meow`, `zoomies`, `loaf`, `pspsps`, `tuna`, `beans`, `catnip`, `sleep`, or `boop`. Hold Beansprout for 650 ms for the secret menu; desktop users can right-click or focus the portrait and press Shift+Enter. Escape stops large effects and closes the menu.

## Contextual animations

Call `celebrateConfirmedSave` only after the validated save function returns a receipt. The display survives editor closure and deduplicates receipt IDs. The shared transaction write hook triggers the same sorting box for confirmed one-off category assignments (including recategorization and clearing overrides), and merchant rule creation or edits. Rule notices show the saved category/subcategory, not a claim that a particular transaction was changed. Category creation, rule deletion, and review proposals remain separate operations. A review proposal is **not** an applied change.

## Test

Run `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build`. Unit tests are in `lib/delights/*.test.ts`. Use fixture data, never a live workbook. Exercise individual effects through the registry or secret menu, including rapid repeated activation, navigation, reduced motion, and mobile gestures. Use injected randomness or temporarily adjust local probabilities for rare effects, then restore defaults.
