// sketch.js
// p5.js entry point — loads India GeoJSON, computes projection, renders watercolor map.
//
// Phase 1: plain outline render.
// Phase 2: Tyler Hobbs watercolor on Maharashtra only.
// Phase 3: full map, all 37 regions, area-sorted, palette-colored, offscreen buffer.
// Phase 4: paper texture + ocean watercolor wash rendered beneath the land.

// ── Portrait aspect ratio (width ÷ height of the 1080 × 1296 spec) ───────────
const CANVAS_ASPECT = 1080 / 1296;

// ── Projection padding (px) ───────────────────────────────────────────────────
const TOP_CLEARANCE = 60;   // breathing room above Kashmir
const H_PADDING     = 40;   // horizontal padding per side

// ── GeoJSON property key for state/UT names ───────────────────────────────────
// Source: adarshbiradar/maps-geojson — 37 features (28 states + 9 UTs).
const STATE_NAME_KEY = 'st_nm';

// ── Earthy watercolor palette ─────────────────────────────────────────────────
// Six pigment-inspired colors drawn from Indian mineral and botanical dyes.
// States are assigned deterministically by name hash so the same map regenerates
// consistently (until Phase 6 re-seeds randomness).
const PALETTE = [
  [145, 78,  45],   // oxidised-earth terracotta   — Deccan plateau soil
  [165, 90,  50],   // burnt sienna                — Rajasthan sandstone
  [170, 130, 60],   // raw ochre                   — Bengal mustard fields
  [70,  90,  130],  // indigo                      — dyer's blue accent
  [160, 80,  80],   // madder rose                 — lac pigment
  [120, 115, 70],   // olive                       — dry-season grass & scrub
];

// ── Ocean polygon (geographic coordinates, [lon °E, lat °N]) ─────────────────
// A hand-tuned closed ring approximating the Indian Ocean, Arabian Sea, and
// Bay of Bengal.  Points are deliberately extended off-canvas on all sides so
// the watercolor deformation bleeds naturally off the edges.
//
// Northern boundary at lat ~23-25°N stays south of Pakistan / Bangladesh /
// Nepal territory, so those areas remain as bare paper (correct for v0).
// Where India's states cover the polygon, land paints over the ocean wash.
const OCEAN_POLY_GEO = [
  [61, 25],   // NW  — Arabian Sea, off-canvas left, northern cap west
  [61,  5],   // SW  — off-canvas left
  [72,  2],   // south-west curve under subcontinent
  [80, -4],   // due south — off-canvas bottom (far below Kanyakumari)
  [88,  2],   // south-east curve
  [102, 7],   // SE  — Bay of Bengal, off-canvas right
  [102, 24],  // NE  — off-canvas right, northern cap east
  [88, 23],   // north — angles inland to clear Bangladesh / Myanmar coast
  [80, 24],   // north — centre
  [68, 25],   // north — above Gujarat, back toward west
  // ring closes implicitly back to [61, 25] via the deformPolygon % n wrap
];

// ── Module-level state ────────────────────────────────────────────────────────
let indiaGeoJSON;   // loaded in preload()
let mapBuffer;      // p5.Graphics offscreen buffer — the full watercolor map lives here

// Geographic bounding box across all features (set in computeBoundingBox)
let bboxMinLon, bboxMaxLon, bboxMinLat, bboxMaxLat;

// Equirectangular projection parameters (set in computeProjection, used by project)
let projScale;      // canvas pixels per degree
let projOffsetX;    // horizontal shift for centering
let projOffsetY;    // vertical shift so Kashmir sits at TOP_CLEARANCE

// Phase 5 — hover interaction
let hoveredFeature = null;   // the GeoJSON feature currently under the cursor, or null
let bloomBuffer;              // transparent p5.Graphics overlay — painted only on hover

// Phase 6 — seed + edition
let currentSeed  = '';           // 6-char hex edition identifier, set fresh on each repaint
let paletteOrder = [0,1,2,3,4,5]; // shuffled permutation of PALETTE indices; changes per repaint


// ── preload ───────────────────────────────────────────────────────────────────
// p5 blocks setup() until all loadJSON calls resolve.
function preload() {
  indiaGeoJSON = loadJSON(
    'https://cdn.jsdelivr.net/gh/adarshbiradar/maps-geojson/india.json'
  );
}


// ── setup ─────────────────────────────────────────────────────────────────────
// Runs once after preload().  Creates the canvas, buffers, then delegates the
// first render + edition label to repaint() so that path is shared with the button.
function setup() {
  // pixelDensity(1) is required before createCanvas so that the loadPixels pixel
  // math in paintPaper stays simple: idx = 4 * (y * width + x) with no DPR scaling.
  pixelDensity(1);

  console.log(`[atlas] loaded ${indiaGeoJSON.features.length} features`);

  // 100px reserved below canvas for the controls strip (button + edition label).
  let h = windowHeight - 100;
  let w = h * CANVAS_ASPECT;

  let cnv = createCanvas(w, h);
  cnv.parent(select('main'));

  computeBoundingBox();    // find geographic extents across all GeoJSON coordinates
  computeProjection();     // derive scale + offsets from bounding box + canvas size

  mapBuffer   = createGraphics(w, h);
  bloomBuffer = createGraphics(w, h);   // transparent until a state is hovered

  // Paint first edition — repaint() seeds the RNG, renders, and updates the DOM.
  repaint();

  // Wire the re-paint button; DOM is guaranteed ready at this point.
  document.getElementById('repaint').addEventListener('click', repaint);
}


// ── draw ──────────────────────────────────────────────────────────────────────
// Runs every frame.  All three operations are cheap: two buffer blits and an
// optional p5 text draw.  The expensive watercolor work lives in setup() and in
// mouseMoved() (bloom rebuild), never here.
function draw() {
  // 1. Pre-rendered base: paper texture + ocean + all 37 state washes.
  image(mapBuffer, 0, 0);

  // 2. Bloom overlay — fully transparent when no state is hovered, otherwise
  //    holds the brightened wash for the active state.
  image(bloomBuffer, 0, 0);

  // 3. Tooltip — redrawn every frame so it tracks the live cursor position.
  if (hoveredFeature) {
    drawTooltip(hoveredFeature);
  }
}


// ── mouseMoved ────────────────────────────────────────────────────────────────
// p5 fires this whenever the mouse moves.  Runs hit-testing against all 37
// features via interaction.js; rebuilds the bloom buffer only when the active
// state changes — NOT on every mouse event.
function mouseMoved() {
  let newHovered = findHoveredState(mouseX, mouseY, indiaGeoJSON.features, project);

  if (newHovered !== hoveredFeature) {
    hoveredFeature = newHovered;

    // Reset to transparent — removes the old state's bloom in one call.
    bloomBuffer.clear();

    // Repaint with the new state's bloom (omitted when moving off all land).
    if (hoveredFeature) {
      renderBloom(hoveredFeature, bloomBuffer);
    }
  }
}


// ── renderBloom ───────────────────────────────────────────────────────────────
// Renders a brightened watercolor wash of `feature` into buffer `g`.
// Called only when hoveredFeature changes — this keeps the 60fps draw() loop cheap.
//
// Bloom vs base render:
//   layers 15   (vs 35) — lighter overlay; doesn't obliterate the base render
//   opacity 8   (vs 12) — softer accumulation
//   color +30   per channel — raises luminance while preserving the palette hue
function renderBloom(feature, g) {
  let name = feature.properties[STATE_NAME_KEY] || '';

  // Brighten the state's deterministic palette color by +30 on each channel.
  let idx      = stateColorIndex(name);
  let [r, gv, b] = PALETTE[idx];
  let bloomCol = color(
    min(r  + 30, 255),
    min(gv + 30, 255),
    min(b  + 30, 255)
  );

  let rings = collectOuterRings(feature.geometry);

  for (let ring of rings) {
    // Match the variance formula from the base render so edges align.
    let diag     = ringBoundsDiagonal(ring);
    let variance = constrain(diag * 0.04, 3, 8);

    renderWatercolor(g, ring, bloomCol, {
      layers:      15,
      baseOpacity:  8,
      variance,
      depth:        5,
      colorJitter:  5,
    });
  }
}


// ── drawTooltip ───────────────────────────────────────────────────────────────
// Draws a floating label near the cursor showing the hovered state's name.
// Entirely p5-drawn — no HTML elements so it composites naturally on the canvas.
//
// Positioning is edge-aware: flips left when near the right canvas edge,
// flips above when near the bottom canvas edge.
function drawTooltip(feature) {
  let name = feature.properties[STATE_NAME_KEY] || 'Unknown';
  let padX = 8;    // horizontal padding inside the box
  let padY = 5;    // vertical padding inside the box
  let offX = 14;   // px right of cursor to start the box
  let offY = 14;   // px below cursor to start the box

  push();   // save fill, stroke, textFont, textSize, textAlign — restored at pop()

  textFont('Spectral');
  textSize(16);

  // Measure the text at the actual render font + size before sizing the box.
  let tw   = textWidth(name);
  let asc  = textAscent();
  let desc = textDescent();
  let boxW = tw + padX * 2;
  let boxH = asc + desc + padY * 2;

  // Default position: 14px right and 14px below the cursor.
  let bx = mouseX + offX;
  let by = mouseY + offY;

  // Flip left when the box would overflow the right canvas edge.
  if (bx + boxW > width)  bx = mouseX - offX - boxW;
  // Flip above when the box would overflow the bottom canvas edge.
  if (by + boxH > height) by = mouseY - offY - boxH;

  // Background — semi-opaque warm dark brown rounded rectangle.
  noStroke();
  fill(60, 40, 25, 220);
  rect(bx, by, boxW, boxH, 4);   // 4px corner radius

  // State name in paper color, aligned to the top-left of the text area.
  fill(244, 237, 220);   // #F4EDDC — paper warm off-white
  textAlign(LEFT, TOP);
  text(name, bx + padX, by + padY);

  pop();   // restore all graphics state
}


// ── generateSeed ─────────────────────────────────────────────────────────────
// Returns a fresh 6-character uppercase hex string, e.g. "A3F91C".
// This becomes the edition identifier shown to the user and used to seed p5's RNG.
function generateSeed() {
  return Math.floor(Math.random() * 0xFFFFFF)
              .toString(16)
              .toUpperCase()
              .padStart(6, '0');
}


// ── hashSeed ──────────────────────────────────────────────────────────────────
// Maps a seed string to a positive integer suitable for p5's randomSeed().
// djb2 algorithm: deterministic, fast, decent distribution for short strings.
function hashSeed(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) {
    // (h << 5) + h  =  h * 33  — djb2's core multiply-and-XOR step
    h = ((h << 5) + h) + str.charCodeAt(i);
  }
  return Math.abs(h);
}


// ── shufflePalette ────────────────────────────────────────────────────────────
// Fisher-Yates shuffle of paletteOrder using p5's seeded random().
// Must be called AFTER randomSeed() and BEFORE renderFullMap() so the shuffle
// is part of the deterministic sequence — same seed → same color layout.
function shufflePalette() {
  paletteOrder = [0, 1, 2, 3, 4, 5];
  for (let i = paletteOrder.length - 1; i > 0; i--) {
    let j = Math.floor(random(i + 1));                   // seeded random integer in [0, i]
    [paletteOrder[i], paletteOrder[j]] = [paletteOrder[j], paletteOrder[i]];
  }
}


// ── repaint ───────────────────────────────────────────────────────────────────
// Generates a new edition: fresh seed → re-seeded RNG → shuffled palette →
// full map re-render.  Called once from setup() and on every button click.
function repaint() {
  currentSeed = generateSeed();
  randomSeed(hashSeed(currentSeed));      // re-seed p5's RNG before any drawing
  shufflePalette();                       // reassign which palette color each state gets

  renderFullMap(mapBuffer);               // re-render paper + ocean + all 37 states

  bloomBuffer.clear();                    // old bloom coords are stale after re-render
  hoveredFeature = null;

  document.getElementById('edition').textContent = `Edition · ${currentSeed}`;

  redraw();   // queue one frame so the newly rendered buffer appears immediately
}


// ── renderFullMap ─────────────────────────────────────────────────────────────
// Paints the complete layered map into buffer `g` in the correct order:
//   1. Paper texture  (background — shows through semi-transparent washes)
//   2. Ocean wash     (behind all land)
//   3. State watercolors  (large states first so small ones paint on top)
function renderFullMap(g) {
  let t0 = millis();

  // ── Layer 1: paper ─────────────────────────────────────────────────────────
  // Replaces the old g.background() call; paintPaper sets the base + texture.
  paintPaper(g);

  // ── Layer 2: ocean ─────────────────────────────────────────────────────────
  paintOcean(g);

  // ── Layer 3: states ────────────────────────────────────────────────────────
  // Pre-project all rings and compute canvas-space area for sort order.
  let entries = indiaGeoJSON.features.map(feature => {
    let rings     = collectOuterRings(feature.geometry);
    let totalArea = rings.reduce((sum, ring) => sum + polygonArea(ring), 0);
    return { feature, rings, totalArea };
  });

  // Largest area → rendered first (bottom of paint stack).
  // Smallest area → rendered last (on top, never fully occluded by neighbours).
  entries.sort((a, b) => b.totalArea - a.totalArea);

  for (let { feature, rings } of entries) {
    let name = feature.properties[STATE_NAME_KEY] || '';
    let col  = stateColor(name);   // deterministic palette color for this state

    for (let ring of rings) {
      // Scale variance to this ring's physical canvas size.
      // diagonal × 0.04 ≈ 4 % of the state's extent; clamp to [3, 8] px.
      let diag     = ringBoundsDiagonal(ring);
      let variance = constrain(diag * 0.04, 3, 8);

      renderWatercolor(g, ring, col, {
        layers:      35,
        baseOpacity: 12,    // ≈ 4.7 % per layer
        variance,           // dynamic, scaled to polygon size
        depth:       5,     // 2^5 = 32× subdivision
        colorJitter: 10,    // ±10 RGB per layer — hand-painted warmth
      });
    }
  }

  let elapsed = (millis() - t0).toFixed(0);
  console.log(`[atlas] full map rendered in ${elapsed}ms`);
}


// ── paintPaper ────────────────────────────────────────────────────────────────
// Applies three layers of paper texture to the buffer `g`:
//
//   1. Solid warm base (#F4EDDC).
//   2. Perlin noise darkening — very subtle tonal variation across the surface,
//      sampled at spatial scale 0.01 (≈ 100px wavelength) for large-grained variation.
//      Applied via pixel manipulation for performance (no per-pixel shape draw calls).
//   3. Random fiber specks — 35 tiny dark ellipses mimicking embedded paper fibers.
//   4. Radial vignette — edges slightly darker than the center via a native canvas
//      radial gradient, invisible at arm's length, visible on close inspection.
//
// Requires pixelDensity(1) (set in setup) for the pixel-array math to be correct.
function paintPaper(g) {

  // 1. Solid base
  g.background('#F4EDDC');

  // 2. Perlin noise overlay — pixel manipulation
  //
  // We sample noise every `step` pixels, compute a darkening value (0–20 units per
  // channel), then apply it to every pixel in the step×step block.  This is faster
  // than drawing one shape per sample because it avoids p5's per-shape setup cost.
  //
  // Darkening of 20/255 ≈ 7.8 % — beneath the threshold of conscious notice but
  // visible as subtle warmth variation when the eye scans the surface.
  g.loadPixels();
  let step = 4;   // sample every 4 logical pixels (~40,000 noise evaluations total)

  for (let y = 0; y < g.height; y += step) {
    for (let x = 0; x < g.width; x += step) {
      // noise() returns 0..1; scale 0.01 → slowly-varying Perlin field (~100px cell)
      let n      = noise(x * 0.01, y * 0.01);
      let darken = Math.round(n * 20);   // 0 to 20 units of channel subtraction

      let xEnd = Math.min(x + step, g.width);
      let yEnd = Math.min(y + step, g.height);

      for (let py = y; py < yEnd; py++) {
        for (let px = x; px < xEnd; px++) {
          let idx = 4 * (py * g.width + px);   // RGBA index (pixelDensity = 1)
          g.pixels[idx]     = Math.max(0, g.pixels[idx]     - darken);  // R
          g.pixels[idx + 1] = Math.max(0, g.pixels[idx + 1] - darken);  // G
          g.pixels[idx + 2] = Math.max(0, g.pixels[idx + 2] - darken);  // B
          // alpha (idx + 3) stays at 255 — no transparency in the base paper
        }
      }
    }
  }

  g.updatePixels();

  // 3. Paper fibers — tiny dark specks randomly scattered across the surface.
  // Each speck is a different random size and opacity to avoid mechanical repetition.
  g.noStroke();
  for (let i = 0; i < 35; i++) {
    let alpha = random(20, 40);        // ≈ 8–16 % opacity per fiber
    g.fill(80, 60, 40, alpha);
    g.ellipse(
      random(g.width),
      random(g.height),
      random(1, 2.5),
      random(1, 2.5)
    );
  }

  // 4. Vignette — radial gradient: transparent at center, slightly dark at edges.
  // drawingContext gives us the native CanvasRenderingContext2D, which has hardware-
  // accelerated gradient support — no need to approximate with concentric shapes.
  let ctx = g.drawingContext;
  let cx  = g.width  / 2;
  let cy  = g.height / 2;
  // Radius to the farthest corner ensures the gradient reaches all four edges.
  let rad = Math.sqrt(cx * cx + cy * cy) * 1.05;

  let grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
  grad.addColorStop(0,    'rgba(40, 25, 15, 0)');     // center — fully transparent
  grad.addColorStop(0.55, 'rgba(40, 25, 15, 0)');     // still transparent up to ~55 %
  grad.addColorStop(1.0,  'rgba(40, 25, 15, 0.13)');  // edge — 13 % dark brown overlay

  // ctx.save/restore protects p5's internal renderer state from the native call.
  ctx.save();
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, g.width, g.height);
  ctx.restore();
}


// ── paintOcean ────────────────────────────────────────────────────────────────
// Renders a single large watercolor wash representing the seas around India.
// The polygon is defined in geographic space and projected to canvas coordinates.
// It paints BEFORE the states, so every state's watercolor washes over the ocean
// where there is land, leaving the maritime regions as the visible ocean color.
//
// Parameters are tuned for a paler, thinner effect than the land:
//   - fewer layers (25 vs 35) → thinner pigment accumulation
//   - lower opacity (8 vs 12) → softer, more diluted look
//   - higher variance (12 vs 6–8) → more dramatic organic coastline fringe
function paintOcean(g) {
  // Project each geographic [lon, lat] point to canvas [x, y].
  // project() uses the global projScale/projOffsetX/projOffsetY set in computeProjection().
  let ring = OCEAN_POLY_GEO.map(project);

  // Pale muted teal — Indian Ocean blue restrained to the map's earthy register.
  // Not vibrant: this is a pigment wash, not a digital blue.
  let oceanColor = color(140, 180, 175);

  renderWatercolor(g, ring, oceanColor, {
    layers:      25,   // fewer than land → paler, thinner pigment
    baseOpacity:  8,   // lower than land (12) → more diluted appearance
    variance:    12,   // larger jitter → soft organic coastline fringe
    depth:        5,   // 2^5 = 32× subdivision — same as land for consistency
    colorJitter:  6,   // slight blue-green shift per layer
  });
}


// ── collectOuterRings ─────────────────────────────────────────────────────────
// Returns an array of canvas-space rings (outer boundary only, no holes) for
// a given GeoJSON geometry.  Handles Polygon and MultiPolygon.
function collectOuterRings(geometry) {
  let rings = [];

  if (geometry.type === 'Polygon') {
    // coordinates[0] is the outer ring; coordinates[1+] are holes — skip for v0.
    rings.push(geometry.coordinates[0].map(project));

  } else if (geometry.type === 'MultiPolygon') {
    // Each element of coordinates is a polygon; element[0] is its outer ring.
    for (let polygon of geometry.coordinates) {
      rings.push(polygon[0].map(project));
    }
  }

  return rings;
}


// ── stateColor ────────────────────────────────────────────────────────────────
// Returns a p5 color object for a state, deterministically chosen from PALETTE
// via a hash of the state name.  Same name → same color on every load.
function stateColor(name) {
  let idx      = stateColorIndex(name);
  let [r, g, b] = PALETTE[idx];
  return color(r, g, b);
}


// ── stateColorIndex ───────────────────────────────────────────────────────────
// djb2 hash of the state name string → index into PALETTE.
// Math.imul() performs 32-bit integer multiplication (no BigInt needed).
// >>> 0 converts the signed result to an unsigned 32-bit integer before modulo,
// guaranteeing a non-negative index.
function stateColorIndex(name) {
  let h = 5381;
  for (let i = 0; i < name.length; i++) {
    h = Math.imul(h, 33) ^ name.charCodeAt(i);   // djb2: h = h * 33 XOR char
  }
  // paletteOrder is reshuffled on every repaint, so the same state name maps to
  // a different PALETTE entry each edition while still being deterministic per seed.
  return paletteOrder[(h >>> 0) % PALETTE.length];
}


// ── polygonArea ───────────────────────────────────────────────────────────────
// Computes the area of a canvas-space ring using the shoelace formula.
// Result is in canvas square pixels — used only for relative sorting, not geometry.
function polygonArea(ring) {
  let area = 0;
  let n    = ring.length;
  for (let i = 0; i < n; i++) {
    let j  = (i + 1) % n;
    area  += ring[i][0] * ring[j][1];
    area  -= ring[j][0] * ring[i][1];
  }
  return Math.abs(area) / 2;
}


// ── ringBoundsDiagonal ────────────────────────────────────────────────────────
// Returns the length of the bounding-box diagonal for a canvas-space ring (px).
// Used to derive a polygon-size-proportional watercolor variance.
function ringBoundsDiagonal(ring) {
  let minX =  Infinity, maxX = -Infinity;
  let minY =  Infinity, maxY = -Infinity;

  for (let [x, y] of ring) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  let dx = maxX - minX;
  let dy = maxY - minY;
  return Math.sqrt(dx * dx + dy * dy);
}


// ── drawRings ─────────────────────────────────────────────────────────────────
// Renders every ring in a single GeoJSON polygon as plain stroked outlines.
// Used in Phase 1; kept as a utility for Phase 5 debug overlays and hit-testing.
function drawRings(rings) {
  for (let ring of rings) {
    beginShape();
    for (let coord of ring) {
      let [x, y] = project(coord);
      vertex(x, y);
    }
    endShape(CLOSE);
  }
}


// ── project ───────────────────────────────────────────────────────────────────
// Converts a GeoJSON [lon, lat] pair to canvas [x, y] via equirectangular projection.
// India's ~30° span causes negligible distortion without Mercator correction.
function project([lon, lat]) {
  let x = (lon - bboxMinLon) * projScale + projOffsetX;
  let y = (bboxMaxLat - lat) * projScale + projOffsetY;   // y flipped: lat↑ → y↓
  return [x, y];
}


// ── computeBoundingBox ────────────────────────────────────────────────────────
// Walks every coordinate across all features to find geographic min/max extents.
function computeBoundingBox() {
  bboxMinLon =  Infinity;  bboxMaxLon = -Infinity;
  bboxMinLat =  Infinity;  bboxMaxLat = -Infinity;

  for (let feature of indiaGeoJSON.features) {
    walkCoords(feature.geometry, ([lon, lat]) => {
      if (lon < bboxMinLon) bboxMinLon = lon;
      if (lon > bboxMaxLon) bboxMaxLon = lon;
      if (lat < bboxMinLat) bboxMinLat = lat;
      if (lat > bboxMaxLat) bboxMaxLat = lat;
    });
  }
}


// ── walkCoords ────────────────────────────────────────────────────────────────
// Invokes cb([lon, lat]) for every vertex in a Polygon or MultiPolygon geometry.
function walkCoords(geometry, cb) {
  if (geometry.type === 'Polygon') {
    for (let ring of geometry.coordinates)
      for (let coord of ring) cb(coord);

  } else if (geometry.type === 'MultiPolygon') {
    for (let polygon of geometry.coordinates)
      for (let ring of polygon)
        for (let coord of ring) cb(coord);
  }
}


// ── computeProjection ─────────────────────────────────────────────────────────
// Derives projScale, projOffsetX, projOffsetY so the full map fits the canvas
// with TOP_CLEARANCE above Kashmir and is centered horizontally.
// Reads p5's live `width` / `height` globals — stays correct after resizeCanvas().
function computeProjection() {
  let lonSpan = bboxMaxLon - bboxMinLon;
  let latSpan = bboxMaxLat - bboxMinLat;

  let scaleX = (width  - 2 * H_PADDING)            / lonSpan;
  let scaleY = (height - TOP_CLEARANCE - H_PADDING) / latSpan;
  projScale  = Math.min(scaleX, scaleY);   // smaller axis drives — prevents squish

  projOffsetX = (width - lonSpan * projScale) / 2;   // center horizontally
  projOffsetY = TOP_CLEARANCE;                        // pin Kashmir to TOP_CLEARANCE
}


// ── windowResized ─────────────────────────────────────────────────────────────
// Recalculates canvas + buffer dimensions and re-renders the full map on resize.
// Re-rendering is expensive but resize is rare; the result is always crisp.
function windowResized() {
  let h = windowHeight - 100;   // keep 100px for controls strip, same as setup()
  let w = h * CANVAS_ASPECT;

  resizeCanvas(w, h);
  computeProjection();

  // Recreate the base map buffer at new dimensions.
  mapBuffer = createGraphics(w, h);
  renderFullMap(mapBuffer);

  // Reset bloom state — projection changed so old bloom coords are stale.
  bloomBuffer    = createGraphics(w, h);
  hoveredFeature = null;

  redraw();
}
