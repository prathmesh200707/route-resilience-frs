import numpy as np
from collections import deque


def extract_graph_from_skeleton(skeleton: np.ndarray, scale_factor: float = 1.0) -> dict:
    """Extract a graph topology from a binary skeleton image.

    Returns:
        dict with nodes: [{id, x, y, type, degree}] and edges: [{source, target, weight}]
    """
    h, w = skeleton.shape
    padded = np.pad(skeleton, 1, mode='constant')

    # Find all skeleton pixels and classify them
    skeleton_points = set()
    neighbor_counts = {}

    for y in range(1, h + 1):
        for x in range(1, w + 1):
            if padded[y, x] == 1:
                key = (x - 1, y - 1)
                skeleton_points.add(key)
                # Count 8-connected neighbors
                n = int(padded[y-1:y+2, x-1:x+2].sum()) - 1
                neighbor_counts[key] = n

    if not skeleton_points:
        return {'nodes': [], 'edges': []}

    # Classify nodes: endpoints (degree=1), junctions (degree>=3)
    key_points = {}  # (x,y) -> node_id
    node_id = 0
    node_type_map = {}

    for pt, deg in neighbor_counts.items():
        if deg == 1 or deg >= 3:
            key_points[pt] = f'n{node_id}'
            node_type_map[pt] = 'endpoint' if deg == 1 else 'intersection'
            node_id += 1

    # Trace edges between key points along skeleton paths
    edges = []
    visited_edges = set()

    # BFS from each key point to find connected key points
    for start_pt, start_id in key_points.items():
        sx, sy = start_pt
        # BFS along skeleton
        queue = deque([(sx, sy, 0)])
        visited = {(sx, sy)}
        path_lengths = {}

        while queue:
            cx, cy, dist = queue.popleft()
            for dx in [-1, 0, 1]:
                for dy in [-1, 0, 1]:
                    if dx == 0 and dy == 0:
                        continue
                    nx, ny = cx + dx, cy + dy
                    if (nx, ny) in visited:
                        continue
                    if (nx, ny) not in skeleton_points:
                        continue
                    visited.add((nx, ny))
                    new_dist = dist + (1.414 if (dx != 0 and dy != 0) else 1)

                    if (nx, ny) in key_points and (nx, ny) != start_pt:
                        end_id = key_points[(nx, ny)]
                        edge_key = tuple(sorted([start_id, end_id]))
                        if edge_key not in visited_edges:
                            visited_edges.add(edge_key)
                            weight = round(new_dist * scale_factor, 2)
                            edges.append({
                                'source': edge_key[0],
                                'target': edge_key[1],
                                'weight': weight,
                            })

                    if new_dist <= 500:
                        queue.append((nx, ny, new_dist))

    # Build node list with degree (from edge count)
    edge_count = {}
    for e in edges:
        edge_count[e['source']] = edge_count.get(e['source'], 0) + 1
        edge_count[e['target']] = edge_count.get(e['target'], 0) + 1

    nodes = []
    for pt, nid in key_points.items():
        nodes.append({
            'id': nid,
            'x': pt[0],
            'y': pt[1],
            'type': node_type_map[pt],
            'degree': edge_count.get(nid, 0),
        })

    return {'nodes': nodes, 'edges': edges}
