// Draws 3D faces into a 2D buffer with the painter's algorithm:
// backface culling, near-plane clipping, sort far to near, then fill.
// No Node imports; browser-safe.

import { faceNormal, faceCentre } from './mesh.js';
import { worldToCamera } from './camera.js';
import { dot, sub } from './vec3.js';
import { fillPolygon } from './raster.js';

// Sutherland-Hodgman clip of a camera-space polygon against z >= near.
function clipNear(pts, near) {
  const out = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const cur = pts[i];
    const nxt = pts[(i + 1) % n];
    const curIn = cur[2] >= near;
    const nxtIn = nxt[2] >= near;
    if (curIn) out.push(cur);
    if (curIn !== nxtIn) {
      const t = (near - cur[2]) / (nxt[2] - cur[2]);
      out.push([
        cur[0] + (nxt[0] - cur[0]) * t,
        cur[1] + (nxt[1] - cur[1]) * t,
        near,
      ]);
    }
  }
  return out;
}

// Draws `faces` (from src/mesh.js) with camera `cam` into `buf`.
// Faces pointing away are skipped; faces crossing the near plane are cut,
// not dropped. Remaining faces are sorted by the camera depth of their
// centre, far first, and filled with fillPolygon. `shade`, when given, is
// called as shade(face, normal, centre, depth) and must return [r, g, b].
// Returns the number of faces drawn.
export function drawFaces(buf, cam, faces, shade = null) {
  const items = [];
  for (const face of faces) {
    const normal = faceNormal(face);
    const centre = faceCentre(face);
    // Skip faces that point away from the camera.
    if (dot(normal, sub(centre, cam.pos)) >= 0) continue;
    // Into camera space, then clip against the near plane.
    const camPts = face.pts.map((p) => worldToCamera(cam, p));
    const clipped = clipNear(camPts, cam.near);
    if (clipped.length < 3) continue;
    const depth = worldToCamera(cam, centre)[2];
    items.push({ face, normal, centre, clipped, depth });
  }

  // Painter's algorithm: farthest first. A face may carry a sortBias
  // (metres) that pulls its SORT depth towards the camera, so small faces
  // like windows are painted after the wall they sit on even when their
  // centre is deeper; the depth handed to shade stays the true one.
  const sortDepth = (item) => item.depth - (item.face.sortBias || 0);
  items.sort((a, b) => sortDepth(b) - sortDepth(a));

  for (const item of items) {
    const pts = item.clipped.map(([xc, yc, zc]) => [
      cam.width / 2 + (cam.focal * xc) / zc,
      cam.height / 2 - (cam.focal * yc) / zc,
    ]);
    const colour = shade
      ? shade(item.face, item.normal, item.centre, item.depth)
      : item.face.colour;
    fillPolygon(buf, pts, colour);
  }
  return items.length;
}