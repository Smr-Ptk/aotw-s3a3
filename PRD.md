# PRD — Bharat Watercolor Atlas (v0, class submission)

**Repo:** https://github.com/Smr-Ptk/aotw-s3a3
**Course:** Art of the Web — Final Project
**Build target:** ~2 hours, ship to GitHub Pages
**Stack:** p5.js, vanilla HTML/CSS, no build step

---

## 1. Concept

A generative watercolor map of Bharat. Every load paints a unique edition. State boundaries rendered using the Tyler Hobbs polygon-deformation algorithm on warm paper, with a separate watercolor treatment for the ocean. On hover, the state name surfaces near the cursor. A re-paint button regenerates the entire composition with a new random seed.

This is v0 — a deliberately scoped MVP for class submission. v1 (post-class) layers in regional art vignettes, proverbs, mood system, paint-in animations, ornaments, and Devanagari typography.

## 2. Goals

- Ship a working, deployed, genuinely good-looking watercolor map of Bharat in ~2 hours.
- Hit every Art of the Web rubric criterion clearly.
- Establish the technical and aesthetic foundation that v1 builds on.

## 3. Rubric mapping

| Criterion | Coverage |
|---|---|
| Conditional loops + randomness (15 pts) | Tyler Hobbs algorithm uses `randomGaussian()` per polygon edge across thousands of operations per render. Re-paint regenerates seed. |
| User-interactive element (15 pts) | Hover-bloom on states with name display; re-paint button. |
| HTML/CSS pseudo-classes (10 pts) | `:hover`, `:active`, `:focus` on re-paint button; `:has()` on body for hover state. |
| Concept/process explanation (10 pts) | Self-built algorithm, original aesthetic direction — strong critique narrative. |

## 4. User flow

1. Page loads with paper texture.
2. Watercolor map renders (no animated paint-in for v0 — just appears).
3. User hovers over a state. State blooms (re-renders with more saturation). Tooltip with state name appears near cursor.
4. User clicks re-paint button. Map regenerates with new random seed.

## 5. Visual specification

**Canvas**
- Dimensions: 1080 × 1296.
- Bharat positioned with ~60px clearance above Kashmir.

**Paper**
- Base: warm off-white (~#F4EDDC).
- Perlin noise overlay at 10% opacity.
- Subtle vignette at edges.

**Land (Bharat)**
- Tyler Hobbs polygon deformation per state.
- 30–50 layers per state at 3–5% opacity.
- Single default palette for v0: warm earthen tones (ochres, terracottas, deep indigos for accents).
- All 28 states + 8 UTs rendered.

**Water (oceans)**
- Separate watercolor wash, pale blue-green.
- Bleeds gently against land.

**Surrounding countries**
- Unpainted — paper texture shows through.

**Typography**
- Latin only for v0: Spectral (warm editorial serif).
- Tooltip and button styling consistent with serif identity.

**Out of scope for v0**
- Devanagari typography
- Ornaments (compass rose, cartouche)
- Edition numbering display (can add if time)
- Mood system / multiple palettes

## 6. Interaction specification

**Hover**
- Hit testing via `pointInPolygon` against original simplified GeoJSON.
- On hover: state re-renders with bloom (higher saturation, more layers).
- Tooltip with state name appears near cursor, edge-aware positioning.
- On hover-out: tooltip fades, state returns to base render.

**Re-paint button**
- Regenerates random seed.
- Triggers full re-render (no animation for v0 — just instant new map).

## 7. Content specification

**Region coverage**
- All 28 states + 8 UTs rendered geometrically on map.
- Hover content: state name in English only (no proverbs, no vignettes for v0).

## 8. Technical architecture

**Repo structure**
```
/
├── index.html
├── /src
│   ├── sketch.js            // p5 entry point + main loop
│   ├── watercolor.js        // Tyler Hobbs algorithm
│   └── interaction.js       // hover, button
├── /data
│   └── india_states.geojson
├── /styles
│   └── main.css
└── README.md
```

**Data**
- GeoJSON: Survey of India-aligned source for proper Bharat boundaries (POK, Aksai Chin shown as Indian). Verify before committing.
- Simplify with mapshaper.org to ~3000 total vertices for performance.

**Rendering strategy**
- Base map renders once to offscreen buffer at session start.
- Hover bloom re-renders only the affected state on top of buffered base.
- Re-paint regenerates buffer from new seed.

**Hit testing**
- Invisible simplified polygons used for `pointInPolygon` checks.
- Visible watercolor polygons are decorative only.

## 9. Build phases (2-hour sprint)

| Phase | Deliverable | Time |
|---|---|---|
| 1 | Repo scaffold + p5.js loaded + GeoJSON rendered as plain polygons | 20 min |
| 2 | Tyler Hobbs algorithm working on a single state, tuned to look good | 30 min |
| 3 | Apply to all 36 regions, render full map | 20 min |
| 4 | Paper texture + ocean watercolor treatment | 15 min |
| 5 | Hover detection + tooltip + bloom | 20 min |
| 6 | Re-paint button + deploy to GitHub Pages | 15 min |

**Total: 120 min.** Buffer of zero — discipline matters.

## 10. Risks

- **Tyler Hobbs tuning eats more than 30 minutes.** Mitigation: clone axelinternet/p5-watercolor as starting point, don't write from scratch.
- **Performance with 36 states.** Mitigation: offscreen buffer, render once, only re-render hovered state.
- **GeoJSON sourcing/verification.** Mitigation: pre-stage this before the 2-hour clock starts if possible.

## 11. Definition of done (v0)

- All 36 regions render as watercolor on paper.
- Hover shows state name in tooltip with bloom effect.
- Re-paint button works.
- Deployed to GitHub Pages at the repo URL.
- Code is clean, commented enough for line-by-line critique.

## 12. v1 backlog (post-class)

- Regional art vignettes (Warli, Pattachitra, Phad, Tanjore, etc.) on hover.
- Proverbs per region.
- Devanagari typography pairing.
- Mood system (5 moods: Monsoon, Diwali, Pre-Dawn, Festival of Colors, Post-Harvest).
- Elevation-driven watercolor parameters (SRTM heightmap).
- Paint-in cluster-based brushstroke animation.
- Dissolve animation on re-paint.
- Edition numbering display.
- Native Bharatiya ornaments (kolam compass rose, signature cartouche).
- Vercel deploy with custom domain.
