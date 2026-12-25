import type { RendererInput } from '../shared/contracts';

type Point = RendererInput['legs'][number]['from'];

/** Drawing limits. Distance and leg counts always use every leg. */
export const MAX_ROUTES = 150;

export interface Route {
  key: string;
  from: Point;
  to: Point;
  /** First leg that flies this airport pair, in either direction. */
  firstLeg: number;
  flights: number;
}

export interface Stop {
  point: Point;
  /** First leg that touches the airport, and whether it departs from or arrives there. */
  legIndex: number;
  arrival: boolean;
}

export interface RoutePlan {
  routes: Route[];
  stops: Stop[];
}

const pairKey = (a: string, b: string): string => (a < b ? `${a}-${b}` : `${b}-${a}`);

/** The most flown pairs, then an even spread of the rest across the journey. */
function capRoutes(all: Route[]): Route[] {
  if (all.length <= MAX_ROUTES) return all;
  const busiest = [...all]
    .sort((a, b) => b.flights - a.flights || a.firstLeg - b.firstLeg)
    .slice(0, MAX_ROUTES / 3);
  const taken = new Set(busiest);
  const rest = all.filter((route) => !taken.has(route));
  const slots = MAX_ROUTES - busiest.length;
  const spread = Array.from(
    { length: slots },
    (_, i) => rest[Math.floor((i * rest.length) / slots)] as Route,
  );
  return [...busiest, ...spread].sort((a, b) => a.firstLeg - b.firstLeg);
}

/** One drawable route per airport pair, and the airport dots on those routes. */
export function planRoutes(input: Pick<RendererInput, 'legs'>): RoutePlan {
  const pairs = new Map<string, Route>();
  const visits = new Map<string, Stop>();
  input.legs.forEach((leg, legIndex) => {
    const key = pairKey(leg.from.iata, leg.to.iata);
    const route = pairs.get(key);
    if (route) route.flights++;
    else pairs.set(key, { key, from: leg.from, to: leg.to, firstLeg: legIndex, flights: 1 });
    for (const [point, arrival] of [
      [leg.from, false],
      [leg.to, true],
    ] as const) {
      if (!visits.has(point.iata)) visits.set(point.iata, { point, legIndex, arrival });
    }
  });
  const routes = capRoutes([...pairs.values()]);
  const drawn = new Set(routes.flatMap((route) => [route.from.iata, route.to.iata]));
  return { routes, stops: [...visits.values()].filter((s) => drawn.has(s.point.iata)) };
}
