# Art style guide

This is the **target specification** for future work on the home page and every game; it does not assert that the current implementation meets it. The single direction is **Cozy North Pole cartoon**: cartoony, code-drawn flat vector shapes, thick dark outlines, rounded silhouettes, soft drop shadows, and lively motion and effects. Use flat colour fills; gradients are only for sky backgrounds and glow. No Street Fighter-style pixel art or detailed shaded sprites.

The North Pole waiting room and Festive Fighters are explicit exceptions: they use the supplied pixel
character sprites in `public/sprites/` and the selected character portrait above
the room or health display, rather than code-drawn character bodies.

## Colour, shape and type

Use this exact gameplay palette; import shared values rather than inventing colours:

| Name | Hex | Use |
| --- | --- | --- |
| Ink | `#1A1423` | Outlines, text |
| Night | `#14233C` | Backgrounds, sky |
| Snow | `#F4F7FB` | Snow, highlights |
| Cream | `#FFF4E0` | UI panels |
| Candy | `#D7263D` | Primary accent, Santa, ribbons |
| Pine | `#1F7A4D` | Trees, secondary accent |
| Gold | `#F2B134` | Stars, buttons, rewards |
| Ice | `#8FD3E8` | Ice, aurora, cold UI states |
| Cocoa | `#6B3E26` | Wood, gingerbread, reindeer |

UI may use tints and shades. The only opacity/blending exceptions are transparent shadows and the permitted gradients. Use ink outlines at 3 logical px multiplied by device pixel ratio at device resolution, with round joins. UI panels and buttons have a 12 logical px radius. Use a soft ink shadow at 25% opacity, offset (0, 4) and blur 8 logical px; omit it when it harms legibility.

Use **Luckiest Guy** for headings and **Fredoka** for UI and body text, both from Google Fonts under the OFL. Do not use other fonts.

## Mobile and architecture

- Use the rendering engine and React/Vite architecture already established by this project; do not introduce or switch engines for game art. Keep games as registered plugins with their own player-facing React component, serializable round state, and host-validated actions. Put shared hub, results, pause, drawing helpers and common screens in reusable project components/modules. Draw reusable code art once when practical and render it sharply at the device pixel ratio. Design layouts to fit the available viewport, centred and portrait-first. If native app stores become a goal, evaluate wrapping the existing application rather than replacing its rendering engine.
- Design at 390 × 844; support 360 × 640 through 430 × 932. Check layouts at 360 px wide.
- Touch targets are at least 48 × 48 logical px with at least 8 px gaps. Body text is at least 16 px and labels at least 14 px. Put controls in the bottom third and score/status in a top bar. Place no interactive elements in the top 10% or in notches or safe areas.
- Target 60 fps on mid-range mobile. Keep compressed first load below 1.5 MB before the first game is playable, and Tier 2 images at or below 2 MB loaded at once. Start audio only after the first tap.

## Art tiers

Future asset destinations are `assets/shared/` and `assets/games/<game-id>/`; these paths are not a claim that assets already exist.

### Tier 1 — code-drawn by default

Draw moving and reusable characters, props, gameplay objects, effects and snow in code, not image files. Share drawing helpers in a reusable art module under `src/`, for example `drawPresent()`, `drawOrnament()`, `drawElf()` and `snowBurst()`. A present uses rounded candy and gold shapes with ink outlines. Implement them using the project's existing rendering engine.

### Tier 2 — generated static art

Use Copilot-generated art only for static, once-seen menu/promo art: posters, menu or hub backgrounds (such as a North Pole village, workshop interior or aurora sky), achievement badges and character portraits. No generated moving gameplay assets.

Start every prompt with a shared style preamble containing the palette hex values, for example:

> Cozy North Pole cartoon, flat vector shapes, thick dark outlines, rounded silhouettes, soft drop shadows and flat colour fills; gradients only in sky backgrounds and glow. Palette: ink #1A1423, night #14233C, snow #F4F7FB, cream #FFF4E0, candy #D7263D, pine #1F7A4D, gold #F2B134, ice #8FD3E8, cocoa #6B3E26. No photorealism.

Save complete prompts in `docs/art/prompts/`. Attach 3–5 approved anchor images from `docs/art/reference/`; this reference destination starts empty, and anchors must be approved before production generation. Both paths are future destinations. Record the prompt, the model shown by Copilot and the date in a generation log. Convert outputs to WebP:

- Posters: 768 × 1024.
- Backgrounds: 1080 × 1920, portrait only.
- Badges and portraits: 512 × 512, transparent.

### Tier 3 — optional 3D

The eight spatial party games and Ice Bump use the existing Three.js renderer: shared, code-built blocky characters and props, without generated models or external moving assets. Positioning alongside teammates and opponents is part of their interaction. Keep the same palette, silhouettes and Christmas theme, within the mobile budget. Detailed imported models remain off by default and must justify their need.

## Snow and motifs

Use a shared, code-drawn `SnowLayer` with two depth layers and density `light`, `normal` or `blizzard`. Default to `light`, with at most 40 flakes on screen; higher densities are for story moments only, never active play. Place snow above the background but below gameplay and tap objects. With `prefers-reduced-motion`, show still snow speckle; pause snow when the tab is hidden.

Use Christmas motifs such as presents, ornaments, candy-cane stripes, pine, gingerbread, workshop, sleighs, aurora, igloos and chimneys. Tier 1 characters use simple shapes and large eyes: round elves, bean-shaped reindeer and a pear-shaped Santa. More detailed realistic human depictions are Tier 2 only, but must remain cartoony and never photorealistic.

In every tier avoid trademarked or licensed characters and signature features (including named red-nosed reindeer and Christmas film characters), religious iconography and photorealism.

## Developer checklist for every game

- Follow the shared direction, palette, typography and shape rules; reuse shared art helpers and values.
- Use the established game-plugin and rendering architecture with shared components; choose Tier 1 by default and follow the approval and logging process for any Tier 2 art. Justify any Tier 3 use.
- Apply the shared snow, motion, layering and content restrictions.
- Check portrait layouts, safe areas, touch targets, text sizes, performance, download and image budgets, and first-tap audio on mobile.
