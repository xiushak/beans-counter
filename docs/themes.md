# Beans Counter themes

[Replace artwork](#replace-artwork) · [Image inventory](#image-inventory) · [Animation and alignment](#animation-and-alignment) · [CSS reference](#css-reference) · [Create a theme](#create-a-theme) · [Verify changes](#verify-changes)

Choose **Theme** on sign-in or in the workspace header. **Default** is the starting style. **Watercolor** changes the artwork, palette, typography, textures and chart finish. They share pages, controls, data, accessibility behavior and interaction code.

| What you want to change | Where to edit |
| --- | --- |
| Default artwork or the common list of image keys | [Default map](../lib/themes/default.ts) and [Default images](../public/themes/default/) |
| Watercolor artwork | [Watercolor map](../lib/themes/watercolor.ts) and [Watercolor images](../public/themes/watercolor/) |
| Theme colors, type and effects | [Default CSS](../lib/themes/default.css) or [Watercolor CSS](../lib/themes/watercolor.css) |
| Available themes, names, fallback and CSS image keys | [Catalog](../lib/themes/catalog.ts) |
| Picker, persistence, favicon and image component | [Provider](../lib/themes/provider.tsx), [layout](../app/layout.tsx), [workspace header](../components/workspace-nav.tsx) and [sign-in](../app/sign-in/page.tsx) |
| Shared layout and styles | [Global CSS](../app/globals.css) and the relevant component’s CSS module |

## Replace artwork

1. Find the key below. Click the filename to inspect the existing art. If the format stays the same, replace that file in `public/themes/<id>/`. Keep its case, transparent margins, orientation and aspect ratio. You can export a higher resolution at the same ratio.
2. For a new filename or format, place the file in that folder and change the **filename** in its theme map. For example, use `"print": "pink-print.png"` in `watercolor.ts`. Keep the key `print`. The catalog builds the public URL. Remove the previous file once nothing uses it.
3. For paper, wash or navigation stroke, edit the CSS URL directly. These three files bypass the map.
4. Check each use of the key. A change to Default also reaches themes that omit that key. Watercolor currently supplies every key, so replacing a Default file alone leaves Watercolor unchanged. A mapped URL that fails to load has no runtime fallback.

**Beansprout markings.** For the signature paw, count left to right as viewed upright. Use brown pads on the white paw, a pink third toe and a narrow pink sliver on the outer edge of toe four. Check `logo`, `print`, `seal` and the paw inside `calendar` together. Keep the pink distinct even in tinted ink prints. Beansprout is a grey tabby with dark stripes, a white chin with a warm tint and four white paws.

## Image inventory

There are 58 keys and 116 mapped files. Watercolor also has [three CSS textures](#css-textures). Sizes below are **source width × height** in pixels for raster images and viewBox units for SVGs. Display sizes vary. The links lead to the files used by this branch.

### Brand, controls and paw markings

| Key | Default | Watercolor | Where it appears and what to preserve |
| --- | --- | --- | --- |
| `logo` | [logo.svg](../public/themes/default/logo.svg) 100×100 | [logo.png](../public/themes/watercolor/logo.png) 160×160 | Header brand and favicon. Keep the white paw readable at 16–32 px. |
| `print` | [print.svg](../public/themes/default/print.svg) 40×40 | [print.webp](../public/themes/watercolor/print.webp) 160×145 | Review trail and saved-change paw stamp. Appears rotated and as small as 16 px. |
| `seal` | [seal.svg](../public/themes/default/seal.svg) 40×40 | [seal.webp](../public/themes/watercolor/seal.webp) 160×151 | Imprint on the category box, investigation notebook and subscription paperwork. Separate from the stamp tool. |
| `calendar` | [calendar.svg](../public/themes/default/calendar.svg) 60×56 | [calendar.webp](../public/themes/watercolor/calendar.webp) 160×153 | Calendar keeper’s desk. The small paw is painted into this file. |
| `pencil` | [pencil.svg](../public/themes/default/pencil.svg) 24×24 | [pencil.webp](../public/themes/watercolor/pencil.webp) 160×160 | Edit transaction button, 16 px. |
| `filters` | [filters.svg](../public/themes/default/filters.svg) 24×24 | [filters.webp](../public/themes/watercolor/filters.webp) 160×113 | Filter choices control, 18 px. |
| `chevron` | [chevron.svg](../public/themes/default/chevron.svg) 16×16 | [chevron.webp](../public/themes/watercolor/chevron.webp) 160×117 | Filter disclosure arrow, 16 px. Keep its resting direction. |
| `top` | [top.svg](../public/themes/default/top.svg) 40×40 | [top.webp](../public/themes/watercolor/top.webp) 160×148 | Scroll-to-top button, 40 px. Keep the upward arrow visible. |

### Portrait, review and interactive effects

| Key | Default | Watercolor | Where it appears and what to preserve |
| --- | --- | --- | --- |
| `portrait` | [portrait.png](../public/themes/default/portrait.png) 448×502 | [portrait.png](../public/themes/watercolor/portrait.png) 448×502 | Sign-in, overview portrait, surprise cat, subscription sleuth and payday supervisor. Align the face with the existing pet target. |
| `nap` | [nap.png](../public/themes/default/nap.png) 480×270 | [nap.png](../public/themes/watercolor/nap.png) 480×270 | Belly-up flop, waking transition, review and subscription office nap. |
| `loaf` | [loaf.webp](../public/themes/default/loaf.webp) 480×335 | [loaf.webp](../public/themes/watercolor/loaf.webp) 480×335 | Rare portrait pose, settings cat and reimbursements decoration. |
| `side-eye` | [side-eye.png](../public/themes/default/side-eye.png) 240×219 | [side-eye.png](../public/themes/watercolor/side-eye.png) 240×219 | Waking overlay, review panel, detective and chart inspector. Check lens and glasses alignment. |
| `reaction-poses` | [reaction-poses.webp](../public/themes/default/reaction-poses.webp) 1024×1024 | [reaction-poses.webp](../public/themes/watercolor/reaction-poses.webp) 1024×1024 | Four portrait reactions. Keep the 2×2 grid described below. |
| `heart` | [heart.svg](../public/themes/default/heart.svg) 40×40 | [heart.webp](../public/themes/watercolor/heart.webp) 160×143 | Boop reaction over the portrait. |
| `tail` | [tail.png](../public/themes/default/tail.png) 176×220 | [tail.png](../public/themes/watercolor/tail.png) 176×220 | Overview and reimbursements cards, including the interactive tail. Preserve the curl and base. |
| `leg` | [leg.svg](../public/themes/default/leg.svg) 64×124 | [leg.webp](../public/themes/watercolor/leg.webp) 120×256 | Vertical reach in the batting scene. White paw at the bottom. |
| `run` | [run.svg](../public/themes/default/run.svg) 230×115 | [run.webp](../public/themes/watercolor/run.webp) 1840×230 | Zoomies runner. See the two animation formats below. |
| `egg` | [egg.svg](../public/themes/default/egg.svg) 100×54 | [egg.webp](../public/themes/watercolor/egg.webp) 160×139 | Egg treat and subscription delivery application. |
| `tuna` | [tuna.svg](../public/themes/default/tuna.svg) 100×54 | [tuna.webp](../public/themes/watercolor/tuna.webp) 160×94 | Fish treat and subscription delivery application. |
| `yogurt` | [yogurt.svg](../public/themes/default/yogurt.svg) 100×54 | [yogurt.webp](../public/themes/watercolor/yogurt.webp) 152×160 | Yogurt treat and subscription delivery application. |

### Loading and layered character parts

| Key | Default | Watercolor | Where it appears and what to preserve |
| --- | --- | --- | --- |
| `curled` | [curled.svg](../public/themes/default/curled.svg) 136×136 | [curled.webp](../public/themes/watercolor/curled.webp) 256×246 | Spinning curled-cat loader. Keep centered. |
| `sleep` | [sleep.svg](../public/themes/default/sleep.svg) 90×78 | [sleep.webp](../public/themes/watercolor/sleep.webp) 256×224 | Nodding head on the kneading loader. |
| `pillow` | [pillow.svg](../public/themes/default/pillow.svg) 142×33 | [pillow.webp](../public/themes/watercolor/pillow.webp) 256×173 | Base of the kneading loader. |
| `chest` | [chest.svg](../public/themes/default/chest.svg) 72×40 | [chest.webp](../public/themes/watercolor/chest.webp) 256×240 | Torso behind the head and mittens in the kneading loader and calendar keeper. |
| `mitten` | [mitten.svg](../public/themes/default/mitten.svg) 26×22 | [mitten.webp](../public/themes/watercolor/mitten.webp) 160×139 | Detached white paw for kneading, the keeper, receipt, stamp, watering can and conveyor lever. |
| `arm` | [arm.svg](../public/themes/default/arm.svg) 58×40 | [arm.webp](../public/themes/watercolor/arm.webp) 256×147 | Horizontal batting paw and filing arm. The white paw points left. |
| `head` | [head.svg](../public/themes/default/head.svg) 99×87 | [head.webp](../public/themes/watercolor/head.webp) 256×256 | Calendar keeper face. Leave room for the separate eyes and moving ear. |
| `ear` | [ear.svg](../public/themes/default/ear.svg) 40×33 | [ear.webp](../public/themes/watercolor/ear.webp) 104×96 | Moving upper-left ear on the keeper. |
| `eye` | [eye.svg](../public/themes/default/eye.svg) 18×18 | [eye.webp](../public/themes/watercolor/eye.webp) 44×44 | One eye reused twice on the keeper. |
| `alarm` | [alarm.svg](../public/themes/default/alarm.svg) 14×23 | [alarm.webp](../public/themes/watercolor/alarm.webp) 71×160 | Exclamation mark beside the keeper’s face. |
| `glasses` | [glasses.svg](../public/themes/default/glasses.svg) 80×30 | [glasses.webp](../public/themes/watercolor/glasses.webp) 160×86 | Keeper audit and chart inspector. Keep the lenses transparent. |
| `watch` | [watch.svg](../public/themes/default/watch.svg) 32×36 | [watch.webp](../public/themes/watercolor/watch.webp) 134×160 | Keeper wristwatch. Moves with the paw. |
| `lens` | [lens.svg](../public/themes/default/lens.svg) 64×64 | [lens.webp](../public/themes/watercolor/lens.webp) 160×159 | Review detective and subscription receipt inspection. The office mirrors it. |

### Sorting, investigations and subscription office

| Key | Default | Watercolor | Where it appears and what to preserve |
| --- | --- | --- | --- |
| `box` | [box.svg](../public/themes/default/box.svg) 89×61 | [box.webp](../public/themes/watercolor/box.webp) 160×149 | Back of the category sorting box, behind the falling bean. |
| `box-front` | [box-front.svg](../public/themes/default/box-front.svg) 93×41 | [box-front.webp](../public/themes/watercolor/box-front.webp) 160×132 | Front lip that hides the falling bean. Also covers the keeper’s torso in the box scene. |
| `book` | [book.svg](../public/themes/default/book.svg) 76×71 | [book.webp](../public/themes/watercolor/book.webp) 160×129 | Investigation notebook beneath the approval seal. |
| `receipt` | [receipt.svg](../public/themes/default/receipt.svg) 113×58 | [receipt.webp](../public/themes/watercolor/receipt.webp) 157×160 | Receipt under the inspection lens. |
| `files` | [files.svg](../public/themes/default/files.svg) 112×34 | [files.webp](../public/themes/watercolor/files.webp) 160×130 | Stack beneath the sleeping office cat. |
| `cabinet` | [cabinet.svg](../public/themes/default/cabinet.svg) 68×73 | [cabinet.webp](../public/themes/watercolor/cabinet.webp) 150×160 | Rear of the filing cabinet. |
| `papers` | [papers.svg](../public/themes/default/papers.svg) 57×41 | [papers.webp](../public/themes/watercolor/papers.webp) 154×160 | Moving stack inside the cabinet. Keep clear of the front drawer. |
| `drawer` | [drawer.svg](../public/themes/default/drawer.svg) 58×31 | [drawer.webp](../public/themes/watercolor/drawer.webp) 160×97 | Foreground of the filing cabinet. |
| `stamp` | [stamp.svg](../public/themes/default/stamp.svg) 30×32 | [stamp.webp](../public/themes/watercolor/stamp.webp) 155×160 | Hand stamp held by the keeper and office paw. The printed mark uses seal. |
| `sheet` | [sheet.svg](../public/themes/default/sheet.svg) 48×38 | [sheet.webp](../public/themes/watercolor/sheet.webp) 158×160 | Turning calendar pages, audit notes, delivery application and office stamping surface. |
| `board` | [board.svg](../public/themes/default/board.svg) 53×64 | [board.webp](../public/themes/watercolor/board.webp) 149×160 | Audit clipboard behind the notes. |
| `check` | [check.svg](../public/themes/default/check.svg) 17×13 | [check.webp](../public/themes/watercolor/check.webp) 160×155 | Audit check mark above the notes. |
| `thread` | [thread.svg](../public/themes/default/thread.svg) 81×82 | [thread.webp](../public/themes/watercolor/thread.webp) 160×150 | Loose strand in the keeper and history yarn scene. |
| `yarn` | [yarn.svg](../public/themes/default/yarn.svg) 44×44 | [yarn.webp](../public/themes/watercolor/yarn.webp) 160×155 | Moving yarn ball paired with the strand. |

### Beans, payday, plants and conveyor

| Key | Default | Watercolor | Where it appears and what to preserve |
| --- | --- | --- | --- |
| `bean` | [bean.svg](../public/themes/default/bean.svg) 21×22 | [bean.webp](../public/themes/watercolor/bean.webp) 160×122 | Surprise paw image and mask, category drop, payday envelope and conveyor. Keep the silhouette transparent around the edges. |
| `gold` | [gold.svg](../public/themes/default/gold.svg) 21×22 | [gold.webp](../public/themes/watercolor/gold.webp) 160×147 | Golden bean in payday delivery and on the conveyor. |
| `mint` | [mint.svg](../public/themes/default/mint.svg) 21×22 | [mint.webp](../public/themes/watercolor/mint.webp) 160×157 | Mint bean on the conveyor. |
| `letter` | [letter.svg](../public/themes/default/letter.svg) 38×32 | [letter.webp](../public/themes/watercolor/letter.webp) 160×105 | Payday envelope in front of the beans for upcoming income. |
| `pot` | [pot.svg](../public/themes/default/pot.svg) 52×34 | [pot.webp](../public/themes/watercolor/pot.webp) 159×160 | Plant base. The bottom of the stem should meet the rim. |
| `sprout` | [sprout.svg](../public/themes/default/sprout.svg) 46×54 | [sprout.webp](../public/themes/watercolor/sprout.webp) 155×160 | Early plant growth stages. Height changes with growth. |
| `leafy` | [leafy.svg](../public/themes/default/leafy.svg) 46×54 | [leafy.webp](../public/themes/watercolor/leafy.webp) 154×160 | Mature plant foliage. |
| `flower` | [flower.svg](../public/themes/default/flower.svg) 28×30 | [flower.webp](../public/themes/watercolor/flower.webp) 160×158 | Annual subscription bloom on top of the plant. |
| `can` | [can.svg](../public/themes/default/can.svg) 60×32 | [can.webp](../public/themes/watercolor/can.webp) 160×124 | Watering can moved with a mitten. |
| `lever` | [lever.svg](../public/themes/default/lever.svg) 16×38 | [lever.webp](../public/themes/watercolor/lever.webp) 106×160 | Conveyor switch, held by a mitten. |
| `belt` | [belt.svg](../public/themes/default/belt.svg) 170×25 | [belt.webp](../public/themes/watercolor/belt.webp) 256×111 | Conveyor beneath moving beans. |

### CSS textures

These are in [Watercolor CSS](../lib/themes/watercolor.css). Default uses plain surfaces or gradients.

| Watercolor file | Variable | Use |
| --- | --- | --- |
| [paper.webp](../public/themes/watercolor/paper.webp) 160×160 | `--paper-grain` | Repeating paper texture across the page, panels, notices and cards. Keep edges seamless and contrast low. |
| [wash.webp](../public/themes/watercolor/wash.webp) 1440×480 | `--wash` | Painted backdrop on headers, cards, sign-in, review, categories, transactions, subscriptions and menus. Allow cropping and stretching. |
| [stroke.webp](../public/themes/watercolor/stroke.webp) 360×104 | `--nav-stroke` | Brushstroke for the active page and mask for the warm hover wash. Leave room for the label. |

## Animation and alignment

- **Portrait reactions** use [a 2×2 background](../lib/delights/beansprout-portrait.module.css). In the current 1024×1024 sheet each cell is 512×512. Top left is stretch, top right is yawn, bottom left is grooming and bottom right is blep. Keep a common baseline and avoid bleeding between cells. [Pet reactions](../lib/delights/portrait/use-portrait-reactions.ts) preload nap and loaf using the current theme.
- **Zoomies** show one 2:1 frame. Default’s SVG animates internally with `--stride-cycles: 0`. Watercolor uses an 1840×230 strip of four 460×230 frames, left to right, and `--stride-cycles: infinite`. Keep the same ground line across frames. Pair a new strip with the CSS override. For a static or self-animated 2:1 image, inherit Default’s setting. The [shared effects CSS](../lib/delights/easter-eggs/effects.module.css) handles travel, turns and reduced motion.
- **Tail and paws** use [a clipped hit area and a 64% bottom pivot](../lib/delights/tail.module.css). Keep the tail rooted at its existing base. [Surprise paw CSS](../lib/delights/surprise-paw.module.css) uses the bean’s alpha as a mask. An opaque background would color the entire rectangle.
- **Layered scenes** position each [Art layer](../lib/delights/shared/art.tsx) inside a shared SVG. The layer stretches to its assigned rectangle with `preserveAspectRatio="none"`. Preserve the original crop and transparent margins. Keep moving pieces separate. The [keeper’s head](../lib/delights/subscriptions/easter-eggs/accountant.tsx) is 100×90 scene units with eye centers at (37, 52) and (69, 52). The [sort animation](../lib/delights/contextual/confirmed-delights.tsx) draws the box, bean, front lip and seal in that order.
- **Other scene coordinates** live in the [loader](../lib/delights/beansprout-loading.tsx), [desk props](../lib/delights/subscriptions/easter-eggs/props.tsx), [subscription office](../lib/delights/subscriptions/office.tsx) and [subscription views](../lib/delights/subscriptions/views/artwork.tsx). Change these shared positions only when every theme should move.

## CSS reference

[Default](../lib/themes/default.css) sets the baseline on `:root`. [Watercolor](../lib/themes/watercolor.css) overrides it under `:root[data-theme="watercolor"]`. Both set `color-scheme: light`. The stylesheets hold exact color values, gradients and font stacks.

| Area | Variables | Default | Watercolor |
| --- | --- | --- | --- |
| Page and text | `--background`, `--foreground`, `--muted`, `--charcoal` | Warm neutral, dark brown text | Ivory, dark teal text |
| Cards, fields and dividers | `--surface`, `--surface-soft`, `--surface-hover`, `--border` | Cream and tan | Paper and pale mint |
| Controls and focus | `--accent`, `--accent-hover`, `--accent-soft`, `--focus` | Terracotta | Teal with burnt orange focus |
| Brand and headings | `--display-font`, `--brand-size`, `--panel-font`, `--panel-size` | Georgia brand at 1.42rem, body font panels at 1.2rem | Iowan or Palatino serif stack, 1.55rem brand and 1.4rem panels |
| Surfaces | `--page-background`, `--paper-grain`, `--wash`, `--paper-shadow` | Solid page and subtle shadow | Textured page, washes and layered shadows |
| Navigation hover | `--nav-hover-background`, `--nav-hover-mask` | Soft surface fill | Apricot and coral gradient masked by `--nav-stroke` |
| Active navigation | `--active-page-background`, `--active-decoration` | Accent fill | Brushstroke and underline |
| Sign-in and overview | `--sign-in-background`, `--hero-background`, `--sock-background` | Warm gradients and striped sock on month turn | Paper, wash and cool stripes. `--peach` is a Watercolor-only gradient color |
| Emphasized totals | `--metric-background`, `--metric-text`, `--metric-blend` | Charcoal with radial lines, normal blend | Teal gradient with paper and wash, multiply and soft light |
| Illustrations | `--illustration-filter`, `--portrait-halo` | Neutral saturation, halo disabled with `none` | Softer contrast, halo enabled with an empty CSS string `""` |
| Running frames | `--stride-cycles` | 0 | infinite |
| Chart shading | `--chart-wash` | 0 | 1 |
| Legends and breakdowns | `--swatch-radius`, `--swatch-wash`, `--bar-height` | Round, plain, 0.5rem | Organic shape, gradient highlights, 0.75rem |

The catalog generates `--art-logo`, `--art-portrait`, `--art-loaf`, `--art-tail`, `--art-bean` and `--art-reaction-poses` from the same map as the React images. Edit the map to change these URLs. The shared [global stylesheet](../app/globals.css) sets `--body-font` and `--mono-font` and exposes Tailwind aliases `--font-sans`, `--font-mono`, `--color-background` and `--color-foreground`.

### Visuals drawn in code

- [Overview](../components/dashboard/dashboard.tsx) uses [Trend](../components/dashboard/trend.tsx) for keyboard and pointer inspection of daily SVG values. [Spending donuts](../components/dashboard/spending-breakdown.tsx) use [container queries and theme washes](../components/dashboard/donut.module.css). Check legend focus, Escape, touch selection, drill-down, negative totals and reduced motion. Keep checking above transactions at full width. [Chart plots](../components/charts/chart-plot.tsx) draw on canvas using computed grid, text and wash values and redraw on theme change. [Legend styles](../components/charts/paint.module.css) apply the swatch tokens. [Series colors](../lib/charts/plot-series.ts) and [breakdown colors](../lib/reports/breakdown-colors.ts) are shared.
- Bean rain uses [CSS shapes](../lib/delights/easter-eggs/effects.module.css) and [particle colors](../lib/delights/easter-eggs/particles.ts). [Batting colors](../lib/delights/paws/paw-config.ts) are shared too. Swapping `bean` does not recolor rain.
- The overview sock, portrait halo, shadows and gradients are CSS. Component modules also contain fixed details such as borders and highlights. For a new theme-specific difference, give it a Default variable and override that variable in the theme stylesheet.

## Create a theme

**Minimum requirement** — one catalog entry. Adding `theme("dusk", "Dusk")` to `themes` in [catalog.ts](../lib/themes/catalog.ts) makes it appear in both pickers and inherit all of Default. No new images are required. Use a unique stable ID starting with a lowercase letter and containing only lowercase letters, digits and hyphens.

1. For custom styling, create `lib/themes/dusk.css`. Override only the properties you want to change.

   ```css
   :root[data-theme="dusk"] {
     --accent: #624372;
     --accent-hover: #493056;
     --accent-soft: #efe6f4;
   }
   ```

2. Import `@import "../lib/themes/dusk.css";` with the other imports after Default in `app/globals.css`. For textures, use root-relative URLs like `url("/themes/dusk/paper.webp")` and add those files to `public/themes/dusk/`.
3. To replace selected images, put them under `public/themes/dusk/` and create `lib/themes/dusk.ts`. For example, add `public/themes/dusk/mark.png` and use this map.

   ```ts
   import type { Artwork } from "./default";

   export const dusk: Partial<Record<Artwork, string>> = {
     logo: "mark.png",
   };
   ```

4. Import `dusk` from `"./dusk"` in the catalog and update the entry to `theme("dusk", "Dusk", dusk)`. Keep the other entries. Update this inventory with the new files, dimensions and any CSS-only dependencies.

### Keep future features shared

Add a new key and baseline file in [default.ts](../lib/themes/default.ts) and `public/themes/default/`. That defines the TypeScript `Artwork` union. Every theme immediately gets the new asset. A partial theme inherits directly from Default.

- For an image, import `ThemeImage` from `@/lib/themes/provider` and render `<ThemeImage art="print" width={40} height={40} alt="" />`. Use meaningful alt text for informative images. Keep accessible control labels in the shared UI.
- In SVG scenes use `<Art name="mitten" x={0} y={0} width={24} height={20} />`. Animate its shared container.
- For CSS backgrounds add the key to `backgrounds` in the catalog and use `var(--art-key)` with the actual key. For imperative consumers use `useTheme().art` in a client component.
- Keep interactions, routes, data and layout in shared components. Avoid per-theme page copies or branching on theme IDs inside features.

### Switching, renaming and removal

The root layout sets a recognized `data-theme` before first paint. Server-rendered images start with Default. The provider synchronizes images and favicon after hydration without remounting the app. The browser stores `beans-counter.theme` per origin and syncs changes between tabs. With storage blocked, selection lasts for the current page. No workbook or account setting is involved.

Change the label while keeping the ID to preserve preferences. To remove an optional theme, delete its catalog entry and import, stylesheet import, stylesheet, map and asset folder. Check for shared references first. An obsolete saved ID falls back to Default. Keep Default complete.

## Verify changes

1. Run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`. [Catalog tests](../lib/themes/catalog.test.ts) check IDs, fallback and mapped file existence. They do not verify CSS URLs, dimensions or visual alignment.
2. Check the browser network panel for missing files, including textures. Check the favicon, sign-in, narrow header, active navigation, focus states and chart readability. Switch with an unsaved memo, reload and open another tab.
3. With fixture data, test the affected scenes at actual size and with reduced motion. For a full pack, check portrait reactions, zoomies, paw trail, tail, loading, chart inspector, sorting, review, subscription desk and plants. See [interaction testing](../lib/delights/README.md) for the scene controls.
