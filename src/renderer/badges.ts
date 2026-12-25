export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BadgeRequest {
  id: string;
  anchorX: number;
  anchorY: number;
  width: number;
  height: number;
  /** Higher is placed first. */
  priority: number;
}

export interface PlacedBadge extends Rect {
  id: string;
  anchorX: number;
  anchorY: number;
}

export const MAX_BADGES = 8;
/** Distances from the city: the near ring first, then one that clears the plane. */
const GAPS = [34, 64] as const;

export const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

export const contains = (outer: Rect, inner: Rect): boolean =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

function candidates({ anchorX: x, anchorY: y, width: w, height: h }: BadgeRequest): Rect[] {
  const at = (left: number, top: number) => ({ x: left, y: top, width: w, height: h });
  return GAPS.flatMap((gap) => [
    at(x - w / 2, y - h - gap),
    at(x - w / 2, y + gap),
    at(x + gap, y - h / 2),
    at(x - w - gap, y - h / 2),
    at(x + gap, y - h - gap),
    at(x - w - gap, y - h - gap),
    at(x + gap, y + gap),
    at(x - w - gap, y + gap),
  ]);
}

/**
 * Greedy screen-space placement. Deterministic: ties break on id. A badge that fits nowhere inside
 * the safe area without covering another badge, anchor or reserved rectangle is left out.
 * `avoid` rectangles block badge boxes only: a city under the plane keeps its label beside it.
 */
export function layoutBadges(
  requests: readonly BadgeRequest[],
  safeArea: Rect,
  reserved: readonly Rect[],
  avoid: readonly Rect[] = [],
): PlacedBadge[] {
  const ordered = [...requests].sort(
    (a, b) => b.priority - a.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  const anchors = ordered.map((r) => ({
    id: r.id,
    x: r.anchorX - 8,
    y: r.anchorY - 8,
    width: 16,
    height: 16,
  }));
  const placed: PlacedBadge[] = [];
  for (const request of ordered) {
    if (placed.length >= MAX_BADGES) break;
    const anchor = anchors.find((a) => a.id === request.id) as Rect;
    if (!contains(safeArea, anchor) || reserved.some((r) => overlaps(r, anchor))) continue;
    const spot = candidates(request).find(
      (c) =>
        contains(safeArea, c) &&
        ![...reserved, ...avoid].some((r) => overlaps(c, r)) &&
        !placed.some((p) => overlaps(c, p)) &&
        !anchors.some((a) => a.id !== request.id && overlaps(c, a)),
    );
    if (spot) {
      placed.push({ ...spot, id: request.id, anchorX: request.anchorX, anchorY: request.anchorY });
    }
  }
  return placed;
}
