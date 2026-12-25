# Themes

Choose **Theme** on sign-in or in the workspace header. Default is the initial look. Watercolor adds paper textures, painted illustrations and chart washes. The choice belongs to this browser and origin. It never changes a workbook or Google account.

## How switching works

- [The catalog](../lib/themes/catalog.ts) supplies picker options, artwork URLs and CSS background variables. IDs are stored under `beans-counter.theme`. Keep them stable when renaming labels.
- [The root layout](../app/layout.tsx) applies a recognized ID to `<html data-theme>` before first paint. The server renders Default images. [The provider](../lib/themes/provider.tsx) updates images and the favicon after hydration, listens for storage changes from other tabs and keeps the same component tree mounted. Missing or obsolete IDs select Default. If storage is blocked, switching still works until reload.
- [Default CSS](../lib/themes/default.css) sets baseline values on `:root`. [Watercolor](../lib/themes/watercolor.css) overrides them under its own selector. Shared styles in [globals.css](../app/globals.css) and CSS modules consume those values.

## Change a feature once

Edit the existing page, component or scene. Keep layout, controls, focus, event handlers, timing and reduced motion in shared code. Read colors from variables such as `var(--surface)` and `var(--foreground)`. Add new visual variables to Default first. Override only values that should differ.

For an image, use a semantic key in the shared component.

```tsx
import { ThemeImage } from "@/lib/themes/provider";

<ThemeImage art="logo" alt="Beans Counter" width={32} height={32} />
```

Use an empty alt for decorative artwork. Inside an animated SVG, use `<Art name="arm" ... />` from [shared/art.tsx](../lib/delights/shared/art.tsx) and keep movement on the shared group. For a CSS background, add the key to `backgrounds` in the catalog and use `var(--art-KEY)`. Canvas drawings should read computed CSS values and redraw when `useTheme()` changes.

Add a new illustration to `public/themes/default/` and register its filename in [default.ts](../lib/themes/default.ts). This defines the shared TypeScript keys. Other themes inherit it automatically. To replace it for one theme, add a file to that theme's folder and map the same key in its manifest. An omitted key inherits the default file. A mapped but missing file fails the asset test.

Keep layer bounds, pivot points and sprite frame order consistent. The Default runner has its own animated SVG. Watercolor uses a four-frame horizontal strip with `--stride-cycles: infinite`. Both use the same path and activation logic.

## Add, edit or remove a theme

1. Pick a unique lowercase ID such as `dusk`. Add `lib/themes/dusk.css` and import it after Default in `app/globals.css`. Start small.

   ```css
   :root[data-theme="dusk"] {
     --accent: #624372;
     --accent-hover: #493056;
   }
   ```

2. Add `theme("dusk", "Dusk")` to the catalog's `themes` array. Both pickers update automatically.
3. For custom art, follow [watercolor.ts](../lib/themes/watercolor.ts), using a partial filename map and `public/themes/dusk/`. Import the map and pass it as the third argument to `theme`. For texture URLs referenced directly by CSS, use the same public folder.
4. To edit a theme, change its CSS, map or assets. To remove an optional theme, delete its catalog entry, imports, CSS, map and public folder. Saved preferences fall back automatically. Keep Default as the complete baseline.

Run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`. With fixture data, switch while editing a memo, hover a chart, trigger a portrait reaction and run zoomies. Check keyboard navigation, narrow screens, reduced motion, reload and a second tab.
