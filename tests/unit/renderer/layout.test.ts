import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  contains,
  layoutBadges,
  MAX_BADGES,
  overlaps,
  type BadgeRequest,
} from '../../../src/renderer/badges';
import { applyPose, cameraPose, projectToScreen } from '../../../src/renderer/camera';
import {
  badgesAt,
  headerRect,
  journeyCities,
  pillRect,
  safeArea,
} from '../../../src/renderer/layout';
import { createTimeline } from '../../../src/renderer/timeline';
import { DEFAULT_VIDEO_CONFIG } from '../../../src/shared/constants/video';
import { busyInput, makeInput, TOUR } from './fixtures';

const request = (id: string, x: number, y: number, priority = 0): BadgeRequest => ({
  id,
  anchorX: x,
  anchorY: y,
  width: 200,
  height: 80,
  priority,
});
const area = { x: 0, y: 0, width: 1000, height: 1000 };

function scene(input = makeInput([...TOUR], { durationSeconds: 15 })) {
  const timeline = createTimeline(input);
  return { input, timeline, cities: journeyCities(input, timeline) };
}

describe('badge collision', () => {
  it('never overlaps badges, even for coincident cities', () => {
    const placed = layoutBadges(
      Array.from({ length: 12 }, (_, i) => request(`c${i}`, 500 + (i % 3) * 30, 500)),
      area,
      [],
    );
    expect(placed.length).toBeGreaterThan(1);
    expect(placed.length).toBeLessThanOrEqual(MAX_BADGES);
    placed.forEach((a, i) =>
      placed.slice(i + 1).forEach((b) => expect(overlaps(a, b)).toBe(false)),
    );
  });

  it('does not depend on request order and favours priority', () => {
    const requests = [request('a', 100, 500), request('b', 110, 500, 5), request('c', 120, 500)];
    const placed = layoutBadges(requests, area, []);
    expect(layoutBadges([...requests].reverse(), area, [])).toEqual(placed);
    expect(placed[0]?.id).toBe('b');
  });

  it('keeps the box off avoided areas while still labelling a city inside one', () => {
    const plane = { x: 450, y: 450, width: 100, height: 100 };
    const [badge] = layoutBadges([request('a', 500, 500)], area, [], [plane]);
    expect(badge).toBeDefined();
    expect(overlaps(badge as NonNullable<typeof badge>, plane)).toBe(false);
  });
});

describe('safe zones', () => {
  const custom = { top: 300, right: 100, bottom: 500, left: 140 };

  it.each([DEFAULT_VIDEO_CONFIG.safeZone, custom])(
    'keeps header, pill and badges inside',
    (zone) => {
      const s = scene(makeInput([...TOUR], { durationSeconds: 15, safeZone: zone }));
      const safe = safeArea(s.input.config);
      expect(safe).toEqual({
        x: zone.left,
        y: zone.top,
        width: 1080 - zone.left - zone.right,
        height: 1920 - zone.top - zone.bottom,
      });
      expect(contains(safe, headerRect(s.input.config))).toBe(true);
      expect(contains(safe, pillRect(s.input.config))).toBe(true);
      for (let frame = 0; frame < 450; frame += 15) {
        const badges = badgesAt(s, frame);
        for (const badge of badges) {
          expect(contains(safe, badge)).toBe(true);
          expect(overlaps(badge, pillRect(s.input.config))).toBe(false);
          expect(overlaps(badge, headerRect(s.input.config))).toBe(false);
        }
      }
    },
  );

  it('centres the globe in the safe area', () => {
    const { timeline } = scene();
    const camera = applyPose(
      new PerspectiveCamera(),
      cameraPose(timeline, 100, 30),
      DEFAULT_VIDEO_CONFIG,
    );
    const centre = projectToScreen(camera, new Vector3(), DEFAULT_VIDEO_CONFIG);
    expect(centre.x).toBeCloseTo(480);
    expect(centre.y).toBeCloseTo(860);
  });
});

describe('determinism', () => {
  it('gives the same pose and badges for a frame whatever was computed before', () => {
    const first = scene();
    const second = scene();
    for (let frame = 0; frame < 450; frame += 90) badgesAt(second, frame);
    for (const frame of [0, 137, 449]) {
      expect(cameraPose(second.timeline, frame, 30)).toEqual(cameraPose(first.timeline, frame, 30));
      expect(badgesAt(second, frame)).toEqual(badgesAt(first, frame));
    }
  });

  it.each([makeInput([...TOUR], { durationSeconds: 15 }), busyInput(), makeInput(['SIN'])])(
    'moves the camera without jumps',
    (input) => {
      const timeline = createTimeline(input);
      let previous = cameraPose(timeline, 0, 30);
      for (let frame = 1; frame < timeline.frames; frame++) {
        const pose = cameraPose(timeline, frame, 30);
        expect(pose.direction.length()).toBeCloseTo(1);
        expect(pose.direction.angleTo(previous.direction)).toBeLessThan(0.16);
        expect(Math.abs(pose.distance - previous.distance)).toBeLessThan(0.16);
        previous = pose;
      }
    },
  );
});
