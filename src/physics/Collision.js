/**
 * 2D Collision Detection primitives and pairwise CollisionSystem.
 * Supports circles, axis-aligned rectangles (AABB), line segments, and capsules
 * (used by rotating flywheels, shafts, and interactive terrace objects).
 */

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function distanceSquared(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

export function pointInCircle(px, py, circle) {
  return distanceSquared(px, py, circle.x, circle.y) <= circle.radius * circle.radius;
}

export function pointInRect(px, py, rect) {
  return (
    px >= rect.x &&
    px <= rect.x + rect.width &&
    py >= rect.y &&
    py <= rect.y + rect.height
  );
}

/**
 * Closest point on line segment AB to point P.
 */
export function pointToSegmentClosest(px, py, x1, y1, x2, y2) {
  const abx = x2 - x1;
  const aby = y2 - y1;
  const abLenSq = abx * abx + aby * aby;

  let t = 0;
  if (abLenSq > 1e-8) {
    t = clamp(((px - x1) * abx + (py - y1) * aby) / abLenSq, 0, 1);
  }

  const cx = x1 + abx * t;
  const cy = y1 + aby * t;
  const distSq = distanceSquared(px, py, cx, cy);
  return {
    x: cx,
    y: cy,
    t,
    distSq,
    dist: Math.sqrt(distSq),
  };
}

export function pointInCapsule(px, py, capsule) {
  const closest = pointToSegmentClosest(
    px,
    py,
    capsule.x1,
    capsule.y1,
    capsule.x2,
    capsule.y2
  );
  return closest.distSq <= capsule.radius * capsule.radius;
}

/**
 * Circle vs Circle collision with contact normal (from A to B) and penetration depth.
 */
export function circleIntersectsCircle(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const rSum = a.radius + b.radius;
  const distSq = dx * dx + dy * dy;

  if (distSq > rSum * rSum) return null;

  const dist = Math.sqrt(distSq);
  const normalX = dist > 1e-6 ? dx / dist : 1;
  const normalY = dist > 1e-6 ? dy / dist : 0;
  const depth = rSum - dist;

  return {
    hit: true,
    normalX,
    normalY,
    depth,
    pointX: a.x + normalX * (a.radius - depth * 0.5),
    pointY: a.y + normalY * (a.radius - depth * 0.5),
  };
}

/**
 * Axis-aligned Rect vs Rect collision with minimum-translation normal and depth.
 */
export function rectIntersectsRect(a, b) {
  const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  if (overlapX < 0) return null;

  const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (overlapY < 0) return null;

  const centerAx = a.x + a.width * 0.5;
  const centerAy = a.y + a.height * 0.5;
  const centerBx = b.x + b.width * 0.5;
  const centerBy = b.y + b.height * 0.5;

  let normalX = 0;
  let normalY = 0;
  let depth = 0;

  if (overlapX < overlapY) {
    normalX = centerBx >= centerAx ? 1 : -1;
    depth = overlapX;
  } else {
    normalY = centerBy >= centerAy ? 1 : -1;
    depth = overlapY;
  }

  return {
    hit: true,
    normalX,
    normalY,
    depth,
    pointX: (Math.max(a.x, b.x) + Math.min(a.x + a.width, b.x + b.width)) * 0.5,
    pointY: (Math.max(a.y, b.y) + Math.min(a.y + a.height, b.y + b.height)) * 0.5,
  };
}

/**
 * Circle vs AABB Rect collision. Normal points from circle to rect.
 */
export function circleIntersectsRect(circle, rect) {
  const closestX = clamp(circle.x, rect.x, rect.x + rect.width);
  const closestY = clamp(circle.y, rect.y, rect.y + rect.height);

  const dx = closestX - circle.x;
  const dy = closestY - circle.y;
  const distSq = dx * dx + dy * dy;

  if (distSq > circle.radius * circle.radius) return null;

  const dist = Math.sqrt(distSq);
  let normalX = 0;
  let normalY = 0;
  let depth = 0;

  if (dist > 1e-6) {
    normalX = dx / dist;
    normalY = dy / dist;
    depth = circle.radius - dist;
  } else {
    // Circle center is inside the rectangle; push out along shallowest axis
    const leftPen = circle.x - rect.x;
    const rightPen = rect.x + rect.width - circle.x;
    const topPen = circle.y - rect.y;
    const bottomPen = rect.y + rect.height - circle.y;
    const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);

    if (minPen === leftPen) normalX = 1;
    else if (minPen === rightPen) normalX = -1;
    else if (minPen === topPen) normalY = 1;
    else normalY = -1;
    depth = circle.radius + minPen;
  }

  return {
    hit: true,
    normalX,
    normalY,
    depth,
    pointX: closestX,
    pointY: closestY,
  };
}

/**
 * Capsule (segment with radius) vs Circle collision. Normal points from capsule to circle.
 */
export function capsuleIntersectsCircle(capsule, circle) {
  const closest = pointToSegmentClosest(
    circle.x,
    circle.y,
    capsule.x1,
    capsule.y1,
    capsule.x2,
    capsule.y2
  );
  const rSum = (capsule.radius || 0) + circle.radius;
  if (closest.distSq > rSum * rSum) return null;

  const dist = closest.dist;
  const normalX = dist > 1e-6 ? (circle.x - closest.x) / dist : 0;
  const normalY = dist > 1e-6 ? (circle.y - closest.y) / dist : -1;

  return {
    hit: true,
    normalX,
    normalY,
    depth: rSum - dist,
    pointX: closest.x,
    pointY: closest.y,
    t: closest.t,
  };
}

export function segmentIntersectsCircle(segment, circle) {
  return capsuleIntersectsCircle({ ...segment, radius: 0 }, circle);
}

/**
 * Line Segment vs Line Segment intersection test.
 */
export function segmentIntersectsSegment(a, b) {
  const rX = a.x2 - a.x1;
  const rY = a.y2 - a.y1;
  const sX = b.x2 - b.x1;
  const sY = b.y2 - b.y1;

  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-8) return null;

  const qpX = b.x1 - a.x1;
  const qpY = b.y1 - a.y1;
  const tA = (qpX * sY - qpY * sX) / denom;
  const tB = (qpX * rY - qpY * rX) / denom;

  if (tA < 0 || tA > 1 || tB < 0 || tB > 1) return null;

  return {
    hit: true,
    pointX: a.x1 + tA * rX,
    pointY: a.y1 + tA * rY,
    tA,
    tB,
  };
}

/**
 * Flip contact normal when operands are swapped so normal always points A -> B.
 */
function invertContact(contact) {
  if (!contact) return null;
  return {
    ...contact,
    normalX: -contact.normalX,
    normalY: -contact.normalY,
  };
}

function getBoundingAabb(shape) {
  if (shape.type === 'circle') {
    return {
      minX: shape.x - shape.radius,
      minY: shape.y - shape.radius,
      maxX: shape.x + shape.radius,
      maxY: shape.y + shape.radius,
    };
  }
  if (shape.type === 'rect') {
    return {
      minX: shape.x,
      minY: shape.y,
      maxX: shape.x + shape.width,
      maxY: shape.y + shape.height,
    };
  }
  if (shape.type === 'capsule') {
    const r = shape.radius || 0;
    return {
      minX: Math.min(shape.x1, shape.x2) - r,
      minY: Math.min(shape.y1, shape.y2) - r,
      maxX: Math.max(shape.x1, shape.x2) + r,
      maxY: Math.max(shape.y1, shape.y2) + r,
    };
  }
  return null;
}

/**
 * Unified collision check between two shapes (`circle`, `rect`, `capsule`).
 */
export function detectShapeCollision(shapeA, shapeB) {
  if (!shapeA || !shapeB) return null;

  if (shapeA.type === 'circle' && shapeB.type === 'circle') {
    return circleIntersectsCircle(shapeA, shapeB);
  }
  if (shapeA.type === 'rect' && shapeB.type === 'rect') {
    return rectIntersectsRect(shapeA, shapeB);
  }
  if (shapeA.type === 'circle' && shapeB.type === 'rect') {
    return circleIntersectsRect(shapeA, shapeB);
  }
  if (shapeA.type === 'rect' && shapeB.type === 'circle') {
    return invertContact(circleIntersectsRect(shapeB, shapeA));
  }
  if (shapeA.type === 'capsule' && shapeB.type === 'circle') {
    return capsuleIntersectsCircle(shapeA, shapeB);
  }
  if (shapeA.type === 'circle' && shapeB.type === 'capsule') {
    return invertContact(capsuleIntersectsCircle(shapeB, shapeA));
  }
  if (shapeA.type === 'capsule' && shapeB.type === 'capsule') {
    const endA = segmentIntersectsSegment(shapeA, shapeB);
    if (endA) {
      return {
        hit: true,
        normalX: 0,
        normalY: -1,
        depth: (shapeA.radius || 0) + (shapeB.radius || 0),
        pointX: endA.pointX,
        pointY: endA.pointY,
      };
    }
    // Check endpoints against opposite capsule
    const checks = [
      capsuleIntersectsCircle(shapeB, { x: shapeA.x1, y: shapeA.y1, radius: shapeA.radius || 0 }),
      capsuleIntersectsCircle(shapeB, { x: shapeA.x2, y: shapeA.y2, radius: shapeA.radius || 0 }),
      invertContact(
        capsuleIntersectsCircle(shapeA, { x: shapeB.x1, y: shapeB.y1, radius: shapeB.radius || 0 })
      ),
      invertContact(
        capsuleIntersectsCircle(shapeA, { x: shapeB.x2, y: shapeB.y2, radius: shapeB.radius || 0 })
      ),
    ];
    return checks.find(Boolean) || null;
  }
  if (shapeA.type === 'capsule' && shapeB.type === 'rect') {
    const midX = (shapeA.x1 + shapeA.x2) * 0.5;
    const midY = (shapeA.y1 + shapeA.y2) * 0.5;
    const samplePoints = [
      { x: shapeA.x1, y: shapeA.y1 },
      { x: midX, y: midY },
      { x: shapeA.x2, y: shapeA.y2 },
    ];
    for (const pt of samplePoints) {
      const hit = circleIntersectsRect({ x: pt.x, y: pt.y, radius: shapeA.radius || 0 }, shapeB);
      if (hit) return hit;
    }
    return null;
  }
  if (shapeA.type === 'rect' && shapeB.type === 'capsule') {
    return invertContact(detectShapeCollision(shapeB, shapeA));
  }

  return null;
}

/**
 * Broadphase + narrowphase collision detector over registered entities.
 * Entities must provide `getCollisionShape()` and may optionally provide
 * `id`, `collidable`, and `onCollision(other, contact)`.
 */
export class CollisionSystem {
  constructor() {
    /** @type {Array<{ entity: Object, layer: string, ignoreIds: Set<string> }>} */
    this.entries = [];
  }

  clear() {
    this.entries = [];
  }

  register(entity, { layer = 'default', ignoreIds = [] } = {}) {
    this.entries.push({
      entity,
      layer,
      ignoreIds: new Set(ignoreIds),
    });
  }

  /**
   * Detect all active collisions across registered collidable entities.
   * @param {{ notify?: boolean }} [options]
   * @returns {Array<{ a: Object, b: Object, contact: Object }>}
   */
  detectAll({ notify = true } = {}) {
    const contacts = [];
    const prepared = [];

    for (const entry of this.entries) {
      if (entry.entity.collidable === false) continue;
      const shape = entry.entity.getCollisionShape?.();
      if (!shape) continue;
      prepared.push({
        ...entry,
        shape,
        aabb: getBoundingAabb(shape),
      });
    }

    for (let i = 0; i < prepared.length; i++) {
      const itemA = prepared[i];
      for (let j = i + 1; j < prepared.length; j++) {
        const itemB = prepared[j];

        if (
          itemA.ignoreIds.has(itemB.entity.id) ||
          itemB.ignoreIds.has(itemA.entity.id)
        ) {
          continue;
        }

        // Broadphase AABB overlap reject
        if (
          itemA.aabb &&
          itemB.aabb &&
          (itemA.aabb.maxX < itemB.aabb.minX ||
            itemA.aabb.minX > itemB.aabb.maxX ||
            itemA.aabb.maxY < itemB.aabb.minY ||
            itemA.aabb.minY > itemB.aabb.maxY)
        ) {
          continue;
        }

        const contact = detectShapeCollision(itemA.shape, itemB.shape);
        if (!contact) continue;

        contacts.push({ a: itemA.entity, b: itemB.entity, contact });

        if (notify) {
          itemA.entity.onCollision?.(itemB.entity, contact);
          itemB.entity.onCollision?.(itemA.entity, invertContact(contact));
        }
      }
    }

    return contacts;
  }
}
