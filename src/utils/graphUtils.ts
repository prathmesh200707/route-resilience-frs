export interface GraphNode {
  id: string;
  x: number;
  y: number;
  type: 'intersection' | 'endpoint' | 'junction';
  degree: number;
}

export interface GraphEdge {
  source: string;
  target: string;
  weight: number;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface NodeCentrality {
  nodeId: string;
  betweenness: number;
  degree: number;
  closeness: number;
  risk: 'Critical' | 'Medium' | 'Low';
}

export interface ConnectivityResult {
  score: number;
  components: number;
  largestComponentSize: number;
}

function bfs(adjList: Map<string, string[]>, source: string): Map<string, number> {
  const dist = new Map<string, number>();
  dist.set(source, 0);
  const queue: string[] = [source];
  let head = 0;
  while (head < queue.length) {
    const u = queue[head++];
    const d = dist.get(u)!;
    for (const v of adjList.get(u) || []) {
      if (!dist.has(v)) {
        dist.set(v, d + 1);
        queue.push(v);
      }
    }
  }
  return dist;
}

function bfsPaths(adjList: Map<string, string[]>, source: string): Map<string, string[]> {
  const prev = new Map<string, string[]>();
  prev.set(source, []);
  const queue: string[] = [source];
  const visited = new Set<string>([source]);
  let head = 0;
  while (head < queue.length) {
    const u = queue[head++];
    for (const v of adjList.get(u) || []) {
      if (!visited.has(v)) {
        visited.add(v);
        prev.set(v, [u]);
        queue.push(v);
      } else {
        const existing = prev.get(v)!;
        const shortest = prev.get(existing[0])?.length ?? 0;
        const current = prev.get(u)!.length;
        if (current + 1 === shortest) {
          existing.push(u);
        }
      }
    }
  }
  return prev;
}

export function betweennessCentrality(graph: GraphData): Map<string, number> {
  const adjList = new Map<string, string[]>();
  for (const node of graph.nodes) adjList.set(node.id, []);
  for (const edge of graph.edges) {
    adjList.get(edge.source)?.push(edge.target);
    adjList.get(edge.target)?.push(edge.source);
  }

  const centrality = new Map<string, number>();
  for (const node of graph.nodes) centrality.set(node.id, 0);

  for (const s of graph.nodes) {
    const prevMap = bfsPaths(adjList, s.id);
    const dist = bfs(adjList, s.id);

    const order = graph.nodes
      .filter(n => dist.has(n.id))
      .sort((a, b) => (dist.get(b.id) || 0) - (dist.get(a.id) || 0));

    const delta = new Map<string, number>();
    for (const n of graph.nodes) delta.set(n.id, 0);

    for (const w of order) {
      const preds = prevMap.get(w.id) || [];
      for (const v of preds) {
        const contrib = ((delta.get(w.id) || 0) + 1) / preds.length;
        delta.set(v, (delta.get(v) || 0) + contrib);
      }
      if (w.id !== s.id) {
        centrality.set(w.id, (centrality.get(w.id) || 0) + (delta.get(w.id) || 0));
      }
    }
  }

  const n = graph.nodes.length;
  if (n > 2) {
    const scale = 1 / ((n - 1) * (n - 2));
    for (const node of graph.nodes) {
      centrality.set(node.id, (centrality.get(node.id) || 0) * scale);
    }
  }

  return centrality;
}

export function edgeBetweennessCentrality(graph: GraphData): Map<string, number> {
  const adjList = new Map<string, string[]>();
  for (const node of graph.nodes) adjList.set(node.id, []);
  for (const edge of graph.edges) {
    adjList.get(edge.source)?.push(edge.target);
    adjList.get(edge.target)?.push(edge.source);
  }

  const edgeCentrality = new Map<string, number>();
  for (const edge of graph.edges) {
    const key = edge.source < edge.target ? `${edge.source}-${edge.target}` : `${edge.target}-${edge.source}`;
    edgeCentrality.set(key, 0);
  }

  const n = graph.nodes.length;
  if (n <= 2) return edgeCentrality;

  for (const s of graph.nodes) {
    const prevMap = bfsPaths(adjList, s.id);
    const dist = bfs(adjList, s.id);

    const order = graph.nodes
      .filter(nd => dist.has(nd.id))
      .sort((a, b) => (dist.get(b.id) || 0) - (dist.get(a.id) || 0));

    const delta = new Map<string, number>();
    for (const nd of graph.nodes) delta.set(nd.id, 0);

    const edgeDelta = new Map<string, number>();
    for (const [key] of edgeCentrality) edgeDelta.set(key, 0);

    for (const w of order) {
      const preds = prevMap.get(w.id) || [];
      for (const v of preds) {
        const contrib = ((delta.get(w.id) || 0) + 1) / preds.length;
        delta.set(v, (delta.get(v) || 0) + contrib);
        const key = v < w.id ? `${v}-${w.id}` : `${w.id}-${v}`;
        edgeDelta.set(key, (edgeDelta.get(key) || 0) + contrib);
      }
    }

    for (const [key, val] of edgeDelta) {
      edgeCentrality.set(key, (edgeCentrality.get(key) || 0) + val);
    }
  }

  const scale = 1 / ((n - 1) * (n - 2));
  for (const [key, val] of edgeCentrality) {
    edgeCentrality.set(key, val * scale);
  }

  return edgeCentrality;
}

export function connectivityScore(graph: GraphData): ConnectivityResult {
  if (graph.nodes.length === 0) return { score: 0, components: 0, largestComponentSize: 0 };

  const adjList = new Map<string, string[]>();
  for (const node of graph.nodes) adjList.set(node.id, []);
  for (const edge of graph.edges) {
    adjList.get(edge.source)?.push(edge.target);
    adjList.get(edge.target)?.push(edge.source);
  }

  const visited = new Set<string>();
  let components = 0;
  let largestSize = 0;

  for (const node of graph.nodes) {
    if (!visited.has(node.id)) {
      components++;
      let size = 0;
      const queue = [node.id];
      visited.add(node.id);
      while (queue.length > 0) {
        const u = queue.pop()!;
        size++;
        for (const v of adjList.get(u) || []) {
          if (!visited.has(v)) {
            visited.add(v);
            queue.push(v);
          }
        }
      }
      largestSize = Math.max(largestSize, size);
    }
  }

  const score = graph.nodes.length > 0 ? (largestSize / graph.nodes.length) * 100 : 0;
  return { score: Math.round(score * 10) / 10, components, largestComponentSize: largestSize };
}

export function shortestPath(graph: GraphData, source: string, target: string): string[] | null {
  const adjList = new Map<string, string[]>();
  for (const node of graph.nodes) adjList.set(node.id, []);
  for (const edge of graph.edges) {
    adjList.get(edge.source)?.push(edge.target);
    adjList.get(edge.target)?.push(edge.source);
  }

  if (!adjList.has(source) || !adjList.has(target)) return null;

  const prev = new Map<string, string>();
  prev.set(source, '');
  const queue = [source];
  let head = 0;
  while (head < queue.length) {
    const u = queue[head++];
    if (u === target) {
      const path: string[] = [];
      let curr = target;
      while (curr !== '') {
        path.unshift(curr);
        curr = prev.get(curr)!;
      }
      return path;
    }
    for (const v of adjList.get(u) || []) {
      if (!prev.has(v)) {
        prev.set(v, u);
        queue.push(v);
      }
    }
  }
  return null;
}

export function allShortestPaths(graph: GraphData): Map<string, string[]> {
  const adjList = new Map<string, string[]>();
  for (const node of graph.nodes) adjList.set(node.id, []);
  for (const edge of graph.edges) {
    adjList.get(edge.source)?.push(edge.target);
    adjList.get(edge.target)?.push(edge.source);
  }

  const pathCounts = new Map<string, string[]>();
  for (const s of graph.nodes) {
    for (const t of graph.nodes) {
      if (s.id >= t.id) continue;
      const path = shortestPath(graph, s.id, t.id);
      if (path) {
        for (let i = 0; i < path.length - 1; i++) {
          const key = `${path[i]}-${path[i + 1]}`;
          if (!pathCounts.has(key)) pathCounts.set(key, []);
          pathCounts.get(key)!.push(`${s.id}->${t.id}`);
        }
      }
    }
  }
  return pathCounts;
}

export function degreeDistribution(graph: GraphData): Map<number, number> {
  const dist = new Map<number, number>();
  for (const node of graph.nodes) {
    dist.set(node.degree, (dist.get(node.degree) || 0) + 1);
  }
  return dist;
}

export function computeNodeRisk(
  centrality: Map<string, number>,
  graph: GraphData
): NodeCentrality[] {
  const values = graph.nodes.map(n => centrality.get(n.id) || 0);
  const maxVal = Math.max(...values, 0.001);

  return graph.nodes.map(n => {
    const c = centrality.get(n.id) || 0;
    const normalized = c / maxVal;
    let risk: 'Critical' | 'Medium' | 'Low';
    if (normalized >= 0.6) risk = 'Critical';
    else if (normalized >= 0.3) risk = 'Medium';
    else risk = 'Low';
    return {
      nodeId: n.id,
      betweenness: Math.round(c * 10000) / 10000,
      degree: n.degree,
      closeness: Math.round(normalized * 100) / 100,
      risk,
    };
  });
}
