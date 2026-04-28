// watercolor.js
// Tyler Hobbs polygon-deformation watercolor algorithm.
//
// ALGORITHM OVERVIEW — two stages:
//
//   Stage 1 — deformPolygon:
//     For every edge A→C of a closed polygon ring, find the midpoint B, then
//     displace it by independent Gaussian noise on x and y to produce B'.
//     Replace the single edge A→C with two edges A→B'  and  B'→C.
//     Recurse on the now-doubled vertex list with half the variance.
//     After `depth` levels the polygon has 2^depth × (original vertex count)
//     vertices, with organic, slightly jittered edges at every scale.
//
//   Stage 2 — renderWatercolor:
//     Call deformPolygon `layers` times, each time with fresh random draws,
//     and fill each result at very low opacity.  Because every layer deforms
//     independently, the shapes pile up with subtle variation — edges pool
//     where layers overlap most, lighter where they diverge.  This mimics
//     how pigment accumulates at the wet boundary of a watercolor wash.


// ── deformPolygon ─────────────────────────────────────────────────────────────
// Takes a closed ring as an array of [x, y] canvas-pixel pairs and returns a
// new ring with every edge recursively midpoint-subdivided and Gaussian-jittered.
//
//   points   — array of [x, y]  (closed ring, last vertex ≠ first vertex)
//   variance — Gaussian std-dev in pixels for midpoint displacement at this level
//   depth    — remaining recursion levels; variance is halved each level down
//
// Returns a new array — the input is never mutated.
function deformPolygon(points, variance, depth) {
  // Base case: no more subdivision needed — return the ring as-is.
  if (depth === 0) return points;

  let subdivided = [];
  let n = points.length;

  for (let i = 0; i < n; i++) {
    let A = points[i];
    let C = points[(i + 1) % n];   // next vertex; % n closes the ring gracefully

    // Always preserve vertex A in the output — we only ADD the displaced midpoint.
    subdivided.push(A);

    // True midpoint B of edge A→C.
    let Bx = (A[0] + C[0]) / 2;
    let By = (A[1] + C[1]) / 2;

    // Displace B on each axis independently by Gaussian noise.
    // randomGaussian(mean, std) is p5's built-in; both axes get separate draws
    // so the midpoint can drift in any direction, not just along the edge normal.
    // `variance` is the std-dev, so ~68 % of midpoints stay within ±variance px.
    let Bpx = Bx + randomGaussian(0, variance);
    let Bpy = By + randomGaussian(0, variance);

    subdivided.push([Bpx, Bpy]);   // insert displaced midpoint between A and C
  }

  // Recurse on the finer ring with halved variance.
  // Halving ensures that each successive level adds micro-jitter proportional to
  // the now-smaller edge lengths, keeping the texture self-similar at every scale.
  return deformPolygon(subdivided, variance / 2, depth - 1);
}


// ── renderWatercolor ──────────────────────────────────────────────────────────
// Renders a closed ring as a watercolor wash by stacking many low-opacity,
// independently deformed filled polygons into the given p5.Graphics context `g`.
//
//   g           — p5.Graphics buffer (or the main canvas via window.* calls)
//   points      — array of [x, y] canvas coords (already projected)
//   col         — p5 color object; alpha is overridden internally by baseOpacity
//   options     — {
//     layers       : number of deformed passes to stack (30–50 typical)
//     baseOpacity  : fill alpha per pass, 0–255 (very low → layers must accumulate)
//     variance     : top-level Gaussian std-dev in canvas pixels
//     depth        : recursion levels for deformPolygon
//     colorJitter  : ±range for per-layer RGB variation (default 0)
//   }
//
// All drawing calls target `g` so this works with both offscreen buffers and
// the main canvas without any global state changes.
function renderWatercolor(g, points, col, options) {
  let { layers, baseOpacity, variance, depth, colorJitter = 0 } = options;

  // Watercolor washes have no ink outline — hard edges break the illusion.
  g.noStroke();

  // Extract RGB once outside the loop so we only pay the conversion cost once.
  // Use local names r/gv/b; 'gv' avoids shadowing the `g` graphics context param.
  let r  = red(col);
  let gv = green(col);
  let b  = blue(col);

  for (let i = 0; i < layers; i++) {
    // Fresh independent deformation each pass — the mechanism that creates pooling.
    // No two layers share the same boundary shape, so overlaps and gaps appear
    // organically rather than as a flat tint.
    let deformed = deformPolygon(points, variance, depth);

    // Optional per-layer color jitter: slight random RGB variation makes layers
    // feel hand-painted rather than mechanically stacked.
    // constrain() keeps values in the valid [0, 255] range.
    let rj = colorJitter > 0 ? constrain(r  + random(-colorJitter, colorJitter), 0, 255) : r;
    let gj = colorJitter > 0 ? constrain(gv + random(-colorJitter, colorJitter), 0, 255) : gv;
    let bj = colorJitter > 0 ? constrain(b  + random(-colorJitter, colorJitter), 0, 255) : b;

    // Very low alpha: individual layers are nearly invisible; the eye perceives
    // only the accumulated density.  Where layers coincide (near the center and
    // the original boundary), pigment is denser — matching real watercolor physics.
    g.fill(rj, gj, bj, baseOpacity);

    g.beginShape();
    for (let [x, y] of deformed) {
      g.vertex(x, y);
    }
    g.endShape(CLOSE);
  }
}
