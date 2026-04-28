// interaction.js
// Hover hit-testing, bloom rendering, and tooltip for the Bharat Watercolor Atlas.
// Phase 5 implementation.

// ── pointInPolygon ────────────────────────────────────────────────────────────
// Standard ray-casting algorithm for point-in-polygon testing.
//
//   point   — [x, y] in canvas pixels
//   ring    — array of [x, y] canvas-space vertices (closed ring; first ≠ last)
//
// Returns true if the point is inside the ring.
//
// ALGORITHM: cast a horizontal ray from the point to +∞ and count how many
// polygon edges it crosses.  Odd count → inside; even → outside.
// The conditional `(yi > py) !== (yj > py)` checks that the edge straddles the
// horizontal ray (one endpoint above, one below).  The second condition computes
// the x-coordinate of the crossing and tests whether it is to the right of px.
function pointInPolygon([px, py], ring) {
  let inside = false;
  let n      = ring.length;

  for (let i = 0, j = n - 1; i < n; j = i++) {
    let xi = ring[i][0],  yi = ring[i][1];
    let xj = ring[j][0],  yj = ring[j][1];

    // Does this edge straddle the horizontal ray at py?
    let straddles = (yi > py) !== (yj > py);

    if (straddles) {
      // x-coordinate where this edge crosses the ray
      let xCross = (xj - xi) * (py - yi) / (yj - yi) + xi;
      // If the crossing is to the right of px, the ray hits this edge
      if (px < xCross) inside = !inside;
    }
  }

  return inside;
}


// ── pointInFeature ────────────────────────────────────────────────────────────
// Tests whether a canvas point lies inside any part of a GeoJSON feature.
//
//   point      — [x, y] canvas coords
//   feature    — a GeoJSON Feature (Polygon or MultiPolygon)
//   projectFn  — the project() function from sketch.js that maps [lon, lat] → [x, y]
//
// For Polygon: tests the outer ring only (holes ignored for v0 — close enough).
// For MultiPolygon: returns true if any outer ring contains the point (handles
// island states like Andaman & Nicobar whose polygons are disjoint).
function pointInFeature(point, feature, projectFn) {
  let geom = feature.geometry;

  if (geom.type === 'Polygon') {
    // coordinates[0] is the outer ring; project it to canvas space and test.
    let ring = geom.coordinates[0].map(projectFn);
    return pointInPolygon(point, ring);

  } else if (geom.type === 'MultiPolygon') {
    // Each element of coordinates is one polygon; test its outer ring.
    // Short-circuit on the first hit — we don't need to find all containing polygons.
    for (let polygon of geom.coordinates) {
      let ring = polygon[0].map(projectFn);
      if (pointInPolygon(point, ring)) return true;
    }
  }

  return false;
}


// ── findHoveredState ──────────────────────────────────────────────────────────
// Scans all GeoJSON features and returns the first one that contains (mx, my).
//
//   mx, my     — current mouse position in canvas pixels (p5's mouseX / mouseY)
//   features   — indiaGeoJSON.features array (all 37 states/UTs)
//   projectFn  — project() from sketch.js
//
// Returns the matching Feature object, or null if the cursor is over paper / ocean.
//
// Iteration order is the original GeoJSON array order.  Near borders this could
// return a neighbour rather than the visually top-most state, but the difference
// is imperceptible at the scale of a watercolor map.
function findHoveredState(mx, my, features, projectFn) {
  let point = [mx, my];

  for (let feature of features) {
    if (pointInFeature(point, feature, projectFn)) {
      return feature;
    }
  }

  return null;
}
