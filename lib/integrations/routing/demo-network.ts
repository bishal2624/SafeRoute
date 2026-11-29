import { haversineMeters, type LatLng } from "@/lib/safety/geometry";
import type { RouteEdgeAttribute, LightingObservation } from "@/lib/safety/scoring";
import type { RawRouteCandidate, RoutingFetchResult, TravelMode } from "./types";

interface DemoNode {
  id: string;
  label: string;
  lat: number;
  lng: number;
}

interface DemoEdge {
  from: string;
  to: string;
  name: string;
  roadClass: string;
  use: string;
  sidewalk: string;
  lit: "yes" | "no" | "unknown";
}

const DEMO_NODES: DemoNode[] = [
  { id: "campus", label: "Demo University North Gate", lat: 18.5152, lng: 73.8424 },
  { id: "river", label: "Demo Riverside Park Entrance", lat: 18.5256, lng: 73.8495 },
  { id: "lane_mid", label: "Demo Canal Shortcut Node", lat: 18.5194, lng: 73.8492 },
  { id: "market", label: "Demo Market Square", lat: 18.5205, lng: 73.8568 },
  { id: "transit", label: "Demo Civic Transit Hub", lat: 18.5179, lng: 73.8648 },
  { id: "boulevard", label: "Demo Main Boulevard Node", lat: 18.5258, lng: 73.8632 },
  { id: "station", label: "Demo Central Station", lat: 18.5285, lng: 73.8742 },
];

const DEMO_EDGES: DemoEdge[] = [
  {
    from: "campus",
    to: "lane_mid",
    name: "Synthetic Back Alley Connector",
    roadClass: "service_other",
    use: "alley",
    sidewalk: "none",
    lit: "no",
  },
  {
    from: "lane_mid",
    to: "market",
    name: "Synthetic Underpass Approach",
    roadClass: "unclassified",
    use: "road",
    sidewalk: "none",
    lit: "no",
  },
  {
    from: "campus",
    to: "river",
    name: "Synthetic North Promenade",
    roadClass: "tertiary",
    use: "footway",
    sidewalk: "both",
    lit: "yes",
  },
  {
    from: "river",
    to: "market",
    name: "Synthetic Civic Plaza Walkway",
    roadClass: "residential",
    use: "sidewalk",
    sidewalk: "both",
    lit: "yes",
  },
  {
    from: "market",
    to: "transit",
    name: "Synthetic South Arterial",
    roadClass: "primary",
    use: "road",
    sidewalk: "none",
    lit: "unknown",
  },
  {
    from: "transit",
    to: "station",
    name: "Synthetic Station South Ramp",
    roadClass: "secondary",
    use: "road",
    sidewalk: "left",
    lit: "unknown",
  },
  {
    from: "market",
    to: "boulevard",
    name: "Synthetic Lit Avenue",
    roadClass: "tertiary",
    use: "sidewalk",
    sidewalk: "both",
    lit: "yes",
  },
  {
    from: "boulevard",
    to: "station",
    name: "Synthetic Pedestrian Concourse",
    roadClass: "residential",
    use: "footway",
    sidewalk: "both",
    lit: "yes",
  },
  {
    from: "river",
    to: "boulevard",
    name: "Synthetic Ridge Footpath",
    roadClass: "residential",
    use: "footway",
    sidewalk: "both",
    lit: "yes",
  },
];

function findNearestNode(point: LatLng): DemoNode {
  let best = DEMO_NODES[0]!;
  let bestDist = Infinity;
  for (const node of DEMO_NODES) {
    const d = haversineMeters(point, node);
    if (d < bestDist) {
      bestDist = d;
      best = node;
    }
  }
  return best;
}

function findSimplePaths(
  startId: string,
  endId: string,
  maxPaths = 3
): Array<{ nodes: DemoNode[]; edges: DemoEdge[]; distanceMeters: number }> {
  const adjacency = new Map<string, Array<{ to: string; edge: DemoEdge; dist: number }>>();
  const nodeMap = new Map(DEMO_NODES.map((n) => [n.id, n]));

  for (const edge of DEMO_EDGES) {
    const a = nodeMap.get(edge.from)!;
    const b = nodeMap.get(edge.to)!;
    const dist = haversineMeters(a, b);
    if (!adjacency.has(edge.from)) adjacency.set(edge.from, []);
    if (!adjacency.has(edge.to)) adjacency.set(edge.to, []);
    adjacency.get(edge.from)!.push({ to: edge.to, edge, dist });
    adjacency.get(edge.to)!.push({ to: edge.from, edge, dist });
  }

  const results: Array<{ nodes: DemoNode[]; edges: DemoEdge[]; distanceMeters: number }> = [];

  function dfs(
    curr: string,
    visited: Set<string>,
    nodes: DemoNode[],
    edges: DemoEdge[],
    dist: number
  ) {
    if (curr === endId) {
      results.push({ nodes: [...nodes], edges: [...edges], distanceMeters: dist });
      return;
    }
    if (nodes.length >= 6) return;

    for (const next of adjacency.get(curr) ?? []) {
      if (visited.has(next.to)) continue;
      visited.add(next.to);
      nodes.push(nodeMap.get(next.to)!);
      edges.push(next.edge);
      dfs(next.to, visited, nodes, edges, dist + next.dist);
      edges.pop();
      nodes.pop();
      visited.delete(next.to);
    }
  }

  const startNode = nodeMap.get(startId);
  if (!startNode) return [];
  dfs(startId, new Set([startId]), [startNode], [], 0);

  results.sort((a, b) => a.distanceMeters - b.distanceMeters);
  return results.slice(0, maxPaths);
}

export function buildDemoSyntheticRoutes(
  origin: LatLng,
  destination: LatLng,
  travelMode: TravelMode = "walk"
): {
  result: RoutingFetchResult;
  syntheticAttributesByRouteId: Record<
    string,
    { edges: RouteEdgeAttribute[]; lighting: LightingObservation[] }
  >;
} {
  const startNode = findNearestNode(origin);
  let endNode = findNearestNode(destination);

  if (startNode.id === endNode.id) {
    endNode = DEMO_NODES.find((n) => n.id !== startNode.id) ?? DEMO_NODES[DEMO_NODES.length - 1]!;
  }

  const speedMetersPerSec =
    travelMode === "walk" ? 1.39 : travelMode === "two_wheeler" ? 5.4 : 5.0;

  const paths = findSimplePaths(startNode.id, endNode.id, 3);
  const syntheticAttributesByRouteId: Record<
    string,
    { edges: RouteEdgeAttribute[]; lighting: LightingObservation[] }
  > = {};

  const routes: RawRouteCandidate[] = paths.map((p, idx) => {
    const id = `demo-graph-${travelMode}-${idx + 1}`;
    const coordinates: LatLng[] = p.nodes.map((n) => ({ lat: n.lat, lng: n.lng }));
    const distanceMeters = Math.round(p.distanceMeters);
    const durationSeconds = Math.round(distanceMeters / speedMetersPerSec);

    const edges: RouteEdgeAttribute[] = p.edges.map((e, eIdx) => ({
      beginShapeIndex: eIdx,
      endShapeIndex: eIdx + 1,
      roadClass: e.roadClass,
      use: e.use,
      sidewalk: e.sidewalk,
      surface: "paved",
      lengthKm: Number((haversineMeters(p.nodes[eIdx]!, p.nodes[eIdx + 1]!) / 1000).toFixed(3)),
      names: [e.name],
    }));

    const lighting: LightingObservation[] = p.edges.map((e, eIdx) => ({
      lat: (p.nodes[eIdx]!.lat + p.nodes[eIdx + 1]!.lat) / 2,
      lng: (p.nodes[eIdx]!.lng + p.nodes[eIdx + 1]!.lng) / 2,
      lit: e.lit,
    }));

    syntheticAttributesByRouteId[id] = { edges, lighting };

    return {
      id,
      provider: "demo-synthetic-graph",
      travelMode,
      isDemo: true,
      distanceMeters,
      durationSeconds,
      coordinates,
      steps: p.edges.map((e, eIdx) => {
        const edgeMeters = Math.round(haversineMeters(p.nodes[eIdx]!, p.nodes[eIdx + 1]!));
        return {
          instruction: `[SYNTHETIC DEMO CORRIDOR] Traverse ${e.name}`,
          streetName: e.name,
          distanceMeters: edgeMeters,
          durationSeconds: Math.round(edgeMeters / speedMetersPerSec),
        };
      }),
      geometrySourceLabel:
        "Synthetic Demonstration Graph (NOT real street-level navigable directions)",
      attribution: "SafeRoute Synthetic Demo Network (illustrative mode only)",
    };
  });

  return {
    result: {
      routes,
      providerUsed: "demo-synthetic-graph",
      cached: false,
    },
    syntheticAttributesByRouteId,
  };
}
