import io
import base64
import heapq
import logging
import numpy as np
from PIL import Image
import torch
import torchvision.transforms as transforms
import cv2
from skimage.morphology import skeletonize

logger = logging.getLogger("road_recovery_ai")

MODEL_INPUT_SIZE = (512, 512)
IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]


def preprocess_image(image_bytes: bytes) -> tuple[torch.Tensor, tuple[int, int], np.ndarray]:
    """Returns model tensor, original (width, height), and RGB numpy array at original size."""
    image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    original_size = image.size
    original_rgb = np.array(image)

    preprocess_transform = transforms.Compose([
        transforms.Resize(MODEL_INPUT_SIZE, interpolation=transforms.InterpolationMode.BILINEAR),
        transforms.ToTensor(),
        transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD)
    ])

    tensor = preprocess_transform(image).unsqueeze(0)
    return tensor, original_size, original_rgb


def _binary_mask_from_logits(logits: torch.Tensor, threshold: float) -> np.ndarray:
    probs = torch.sigmoid(logits).squeeze(0).squeeze(0).detach().cpu().numpy()
    return (probs >= threshold).astype(np.uint8)


def clean_binary_mask(binary_mask: np.ndarray, kernel_size: int = 3) -> np.ndarray:
    """Morphological open/close to remove noise and fill small gaps."""
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (kernel_size, kernel_size))
    opened = cv2.morphologyEx(binary_mask, cv2.MORPH_OPEN, kernel)
    closed = cv2.morphologyEx(opened, cv2.MORPH_CLOSE, kernel)
    return closed


def skeletonize_mask(binary_mask: np.ndarray) -> np.ndarray:
    """Zhang-Suen thinning via scikit-image skeletonize."""
    bool_mask = binary_mask.astype(bool)
    skel = skeletonize(bool_mask)
    return skel.astype(np.uint8)


def _find_endpoints(skel: np.ndarray) -> list:
    padded = np.pad(skel, 1, mode="constant")
    pts = []
    for y in range(1, padded.shape[0] - 1):
        for x in range(1, padded.shape[1] - 1):
            if padded[y, x] == 1:
                n = int(padded[y - 1 : y + 2, x - 1 : x + 2].sum()) - 1
                if n == 1:
                    pts.append((x - 1, y - 1))
    return pts


def find_astar_path(skeleton: np.ndarray, prob_map: np.ndarray, start: tuple, end: tuple, max_dist: int) -> list:
    """Finds a path from start to end using A* search on the grid guided by the probability map."""
    h, w = skeleton.shape
    x1, y1 = start
    x2, y2 = end
    
    pad = 25
    min_x = max(0, min(x1, x2) - pad)
    max_x = min(w - 1, max(x1, x2) + pad)
    min_y = max(0, min(y1, y2) - pad)
    max_y = min(h - 1, max(y1, y2) + pad)
    
    open_set = []
    g_score = {start: 0.0}
    
    def heuristic(x, y):
        return np.hypot(x2 - x, y2 - y)
        
    heapq.heappush(open_set, (heuristic(x1, y1), 0.0, x1, y1))
    came_from = {}
    visited = set()
    
    max_g_limit = max_dist * 30.0
    
    while open_set:
        _, g, cx, cy = heapq.heappop(open_set)
        
        if (cx, cy) == end:
            path = []
            curr = end
            while curr in came_from:
                path.append(curr)
                curr = came_from[curr]
            path.append(start)
            return path[::-1]
            
        if (cx, cy) in visited:
            continue
        visited.add((cx, cy))
        
        if g > max_g_limit:
            continue
            
        for dx in [-1, 0, 1]:
            for dy in [-1, 0, 1]:
                if dx == 0 and dy == 0:
                    continue
                nx, ny = cx + dx, cy + dy
                
                if min_x <= nx <= max_x and min_y <= ny <= max_y:
                    step_dist = 1.4142 if (dx != 0 and dy != 0) else 1.0
                    prob = float(prob_map[ny, nx])
                    
                    cost_multiplier = 1.0 + 35.0 * ((1.0 - prob) ** 2)
                    if skeleton[ny, nx] > 0:
                        cost_multiplier *= 0.5
                        
                    step_cost = step_dist * cost_multiplier
                    next_g = g + step_cost
                    
                    if (nx, ny) not in g_score or next_g < g_score[(nx, ny)]:
                        g_score[(nx, ny)] = next_g
                        came_from[(nx, ny)] = (cx, cy)
                        f = next_g + heuristic(nx, ny)
                        heapq.heappush(open_set, (f, next_g, nx, ny))
                        
    return []


def connect_endpoints_shortest_path(skeleton: np.ndarray, prob_map: np.ndarray, max_dist: int = 50) -> np.ndarray:
    """Connect nearby skeleton endpoints using A* pathfinding guided by probability map."""
    skel = skeleton.copy().astype(np.uint8)
    endpoints = _find_endpoints(skel)
    
    logger.info(f"[Topology Recovery] connect_endpoints_shortest_path: Identified {len(endpoints)} endpoints")
    if len(endpoints) < 2:
        return skel
    
    endpoint_dirs = {}
    for x, y in endpoints:
        dx, dy = _get_endpoint_direction(skel, x, y, lookback=15)
        if dx != 0 or dy != 0:
            endpoint_dirs[(x, y)] = (dx, dy)
    
    used = set()
    for i, (x1, y1) in enumerate(endpoints):
        if (x1, y1) in used:
            continue
        
        best_j = None
        best_score = float('inf')
        best_path = None
        
        for j, (x2, y2) in enumerate(endpoints):
            if i == j or (x2, y2) in used:
                continue
            
            dist = np.hypot(x2 - x1, y2 - y1)
            if dist > max_dist or dist < 10:
                logger.info(f"  -> Skipping pair {(x1, y1)} - {(x2, y2)}: dist={dist:.2f} px is outside range [10, {max_dist}]")
                continue
            
            # Direction alignment check
            vx, vy = (x2 - x1) / dist, (y2 - y1) / dist
            if (x1, y1) in endpoint_dirs:
                dx1, dy1 = endpoint_dirs[(x1, y1)]
                alignment1 = abs(dx1 * vx + dy1 * vy)
                if alignment1 < 0.4:
                    logger.info(f"  -> Skipping pair {(x1, y1)} - {(x2, y2)}: alignment1={alignment1:.2f} < 0.4")
                    continue
            if (x2, y2) in endpoint_dirs:
                dx2, dy2 = endpoint_dirs[(x2, y2)]
                alignment2 = abs(dx2 * vx + dy2 * vy)
                if alignment2 < 0.4:
                    logger.info(f"  -> Skipping pair {(x1, y1)} - {(x2, y2)}: alignment2={alignment2:.2f} < 0.4")
                    continue
            
            path = find_astar_path(skel, prob_map, (x1, y1), (x2, y2), max_dist)
            if not path:
                logger.info(f"  -> Skipping pair {(x1, y1)} - {(x2, y2)}: No A* path found.")
                continue
            
            path_probs = [float(prob_map[py, px]) for px, py in path]
            avg_prob = np.mean(path_probs)
            min_prob = np.min(path_probs)
            strong_prob_ratio = np.mean([p > 0.25 for p in path_probs])
            
            logger.info(f"  -> A* path candidate for {(x1, y1)} - {(x2, y2)} details: avg_prob={avg_prob:.2f}, min_prob={min_prob:.2f}, strong_ratio={strong_prob_ratio:.2f}, length={len(path)}px")
            
            if avg_prob < 0.35:
                logger.info(f"     Rejected: avg_prob={avg_prob:.2f} < 0.35")
                continue
            if min_prob < 0.1:
                logger.info(f"     Rejected: min_prob={min_prob:.2f} < 0.1")
                continue
            if strong_prob_ratio < 0.4:
                logger.info(f"     Rejected: strong_prob_ratio={strong_prob_ratio:.2f} < 0.4")
                continue
            
            score = len(path) / (avg_prob + 1e-6)
            if score < best_score:
                best_score = score
                best_j = j
                best_path = path
        
        if best_j is not None and best_path is not None:
            x2, y2 = endpoints[best_j]
            logger.info(f"  ✅ [Pass 1 Connection Made]: {(x1, y1)} connects to {(x2, y2)} with path length {len(best_path)}")
            for px, py in best_path:
                skel[py, px] = 1
            used.add((x1, y1))
            used.add(endpoints[best_j])
            
    return skel


def _get_endpoint_direction(skel: np.ndarray, x: int, y: int, lookback: int = 10) -> tuple:
    """Estimate road direction at endpoint by walking backward along skeleton."""
    padded = np.pad(skel, 1, mode="constant")
    px, py = x + 1, y + 1
    visited = set()
    path = [(px, py)]
    
    for _ in range(lookback):
        visited.add((px, py))
        neighbors = []
        for dy in [-1, 0, 1]:
            for dx in [-1, 0, 1]:
                if dx == 0 and dy == 0:
                    continue
                nx, ny = px + dx, py + dy
                if padded[ny, nx] == 1 and (nx, ny) not in visited:
                    neighbors.append((nx, ny))
        if not neighbors:
            break
        px, py = neighbors[0]
        path.append((px, py))
    
    if len(path) < 2:
        return (0, 0)
    
    dx = path[-1][0] - path[0][0]
    dy = path[-1][1] - path[0][1]
    norm = np.hypot(dx, dy)
    if norm == 0:
        return (0, 0)
    return (dx / norm, dy / norm)


def bridge_skeleton_gaps(skeleton: np.ndarray, prob_map: np.ndarray = None, max_gap: int = 120) -> np.ndarray:
    """Connect skeleton endpoints by running A* pathfinding guided by probability map (or generated proxy map)."""
    skel = skeleton.copy().astype(np.uint8)
    endpoints = _find_endpoints(skel)
    
    logger.info(f"[Topology Recovery] bridge_skeleton_gaps: Identified {len(endpoints)} endpoints")
    if len(endpoints) < 2:
        return skel
        
    if prob_map is None:
        mask = (skel > 0).astype(np.uint8) * 255
        dilated = cv2.dilate(mask, np.ones((5, 5), np.uint8), iterations=3)
        blurred = cv2.GaussianBlur(dilated.astype(np.float32), (15, 15), 0) / 255.0
        prob_map = np.clip(blurred, 0.05, 1.0)
    
    endpoint_dirs = {}
    for x, y in endpoints:
        dx, dy = _get_endpoint_direction(skel, x, y, lookback=15)
        if dx != 0 or dy != 0:
            endpoint_dirs[(x, y)] = (dx, dy)
    
    used = set()
    
    for (x1, y1), (dx1, dy1) in endpoint_dirs.items():
        if (x1, y1) in used:
            continue
        
        best_j = None
        best_score = float('inf')
        best_path = None
        
        for (x2, y2), (dx2, dy2) in endpoint_dirs.items():
            if (x1, y1) == (x2, y2) or (x2, y2) in used:
                continue
            
            dist = np.hypot(x2 - x1, y2 - y1)
            if dist > max_gap or dist < 10:
                logger.info(f"  -> Skipping pair {(x1, y1)} - {(x2, y2)}: dist={dist:.2f} px is outside range [10, {max_gap}]")
                continue
            
            vx, vy = (x2 - x1) / dist, (y2 - y1) / dist
            dir_match1 = abs(dx1 * vx + dy1 * vy)
            dir_match2 = abs(dx2 * vx + dy2 * vy)
            
            if dir_match1 < 0.4 or dir_match2 < 0.4:
                logger.info(f"  -> Skipping pair {(x1, y1)} - {(x2, y2)}: dir_match1={dir_match1:.2f}, dir_match2={dir_match2:.2f}")
                continue
            
            path = find_astar_path(skel, prob_map, (x1, y1), (x2, y2), max_gap)
            if not path:
                logger.info(f"  -> Skipping pair {(x1, y1)} - {(x2, y2)}: No A* path found.")
                continue
                
            path_probs = [float(prob_map[py, px]) for px, py in path]
            avg_prob = np.mean(path_probs)
            
            logger.info(f"  -> A* path candidate for {(x1, y1)} - {(x2, y2)}: avg_prob={avg_prob:.2f}, length={len(path)}px")
            if avg_prob < 0.15:
                logger.info(f"     Rejected: avg_prob={avg_prob:.2f} < 0.15")
                continue
            
            score = len(path) / (dir_match1 * dir_match2 * (avg_prob + 0.1))
            if score < best_score:
                best_score = score
                best_j = (x2, y2)
                best_path = path
        
        if best_j is not None and best_path is not None:
            logger.info(f"  ✅ [Pass 2 Directional Connection Made]: {(x1, y1)} connects to {best_j} with path length {len(best_path)}")
            for px, py in best_path:
                skel[py, px] = 1
            used.add((x1, y1))
            used.add(best_j)
            
    remaining = [pt for pt in endpoints if pt not in used]
    if len(remaining) >= 2:
        for i, (x1, y1) in enumerate(remaining):
            if (x1, y1) in used:
                continue
            best_j = None
            best_dist = max_gap + 1
            best_path = None
            for j, (x2, y2) in enumerate(remaining):
                if i == j or (x2, y2) in used:
                    continue
                dist = np.hypot(x2 - x1, y2 - y1)
                if dist < best_dist:
                    path = find_astar_path(skel, prob_map, (x1, y1), (x2, y2), max_gap)
                    if path:
                        path_probs = [float(prob_map[py, px]) for px, py in path]
                        avg_p = np.mean(path_probs)
                        logger.info(f"  -> A* path validation (distance fallback) for {(x1, y1)} - {(x2, y2)}: avg_prob={avg_p:.2f}")
                        if avg_p >= 0.15:
                            best_dist = dist
                            best_j = j
                            best_path = path
            if best_j is not None and best_path is not None:
                x2 = remaining[best_j][0]
                y2 = remaining[best_j][1]
                logger.info(f"  ✅ [Pass 2 Fallback Connection Made]: {(x1, y1)} connects to {(x2, y2)} with path length {len(best_path)}")
                for px, py in best_path:
                    skel[py, px] = 1
                used.add((x1, y1))
                used.add(remaining[best_j])
                
    return skel


def count_skeleton_breaks(skeleton: np.ndarray) -> int:
    """Count skeleton endpoints as a proxy for disconnections."""
    padded = np.pad(skeleton, 1, mode="constant")
    count = 0
    for y in range(1, padded.shape[0] - 1):
        for x in range(1, padded.shape[1] - 1):
            if padded[y, x] == 1:
                neighbors = int(padded[y - 1 : y + 2, x - 1 : x + 2].sum()) - 1
                if neighbors == 1:
                    count += 1
    return count // 2


def count_intersections(skeleton: np.ndarray) -> int:
    """Count branching pixels (≥3 skeleton neighbours) using a fast convolution."""
    if skeleton.sum() == 0:
        return 0
    kernel = np.ones((3, 3), dtype=np.uint8)
    kernel[1, 1] = 0
    # Use filter2D for speed (avoids scipy dependency)
    neighbor_count = cv2.filter2D(skeleton.astype(np.uint8), -1, kernel,
                                   borderType=cv2.BORDER_CONSTANT)
    intersections = int(np.sum((skeleton > 0) & (neighbor_count >= 3)))
    return intersections


def compute_road_length_meters(skeleton: np.ndarray,
                                meters_per_pixel: float = 0.5) -> float:
    """Estimate road centreline length in metres.

    Default GSD 0.5 m/px is typical for ~50 cm resolution satellite imagery.
    Diagonal pixels are weighted √2 ≈ 1.414 vs 1.0 for axis-aligned pixels.
    """
    if skeleton.sum() == 0:
        return 0.0
    skel = (skeleton > 0).astype(np.uint8)
    # Separate diagonal vs axis-aligned pixels
    kernel_axial = np.array([[0, 1, 0], [1, 0, 1], [0, 1, 0]], dtype=np.uint8)
    kernel_diag  = np.array([[1, 0, 1], [0, 0, 0], [1, 0, 1]], dtype=np.uint8)
    axial_nb = cv2.filter2D(skel, -1, kernel_axial, borderType=cv2.BORDER_CONSTANT)
    diag_nb  = cv2.filter2D(skel, -1, kernel_diag,  borderType=cv2.BORDER_CONSTANT)
    # Weight: if pixel has only diagonal neighbours → diagonal pixel
    is_diagonal = (skel > 0) & (diag_nb > 0) & (axial_nb == 0)
    n_axial = int(np.sum(skel > 0)) - int(np.sum(is_diagonal))
    n_diag  = int(np.sum(is_diagonal))
    length_px = n_axial * 1.0 + n_diag * 1.4142
    return round(length_px * meters_per_pixel, 1)



def compose_overlay(original_rgb: np.ndarray, skeleton: np.ndarray) -> np.ndarray:
    """Draw green skeleton lines on the original image."""
    overlay = original_rgb.copy()
    ys, xs = np.where(skeleton > 0)
    overlay[ys, xs] = [0, 255, 100]
    return overlay


def resize_mask_to_original(mask: np.ndarray, original_size: tuple[int, int]) -> np.ndarray:
    """Resize binary mask to original image dimensions."""
    mask_img = Image.fromarray((mask * 255).astype(np.uint8), mode="L")
    mask_img = mask_img.resize(original_size, resample=Image.Resampling.NEAREST)
    return (np.array(mask_img) >= 128).astype(np.uint8)


def array_to_base64_png(arr: np.ndarray, mode: str = "L") -> str:
    if mode == "L":
        if arr.max() <= 1:
            arr = (arr * 255).astype(np.uint8)
        img = Image.fromarray(arr.astype(np.uint8), mode="L")
    else:
        img = Image.fromarray(arr.astype(np.uint8), mode="RGB")

    buffered = io.BytesIO()
    img.save(buffered, format="PNG")
    encoded = base64.b64encode(buffered.getvalue()).decode("utf-8")
    return f"data:image/png;base64,{encoded}"


def postprocess_logits_to_results(
    logits: torch.Tensor,
    original_size: tuple[int, int],
    original_rgb: np.ndarray,
    threshold: float = 0.5,
) -> dict:
    """Full pipeline: threshold → morphology → skeleton → overlay."""
    binary_mask = _binary_mask_from_logits(logits, threshold)
    binary_mask = clean_binary_mask(binary_mask)
    close_kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11))
    binary_mask = cv2.morphologyEx(binary_mask, cv2.MORPH_CLOSE, close_kernel)
    binary_mask = resize_mask_to_original(binary_mask, original_size)

    skeleton = skeletonize_mask(binary_mask)
    skeleton = bridge_skeleton_gaps(skeleton, max_gap=60)

    overlay_rgb = compose_overlay(original_rgb, skeleton)

    total_pixels = binary_mask.size
    road_pixels = int(np.sum(binary_mask > 0))
    road_percentage = round((road_pixels / total_pixels) * 100, 2)
    breaks_count = count_skeleton_breaks(skeleton)

    mask_vis = (binary_mask * 255).astype(np.uint8)
    skeleton_vis = (skeleton * 255).astype(np.uint8)

    return {
        "road_mask": array_to_base64_png(mask_vis, mode="L"),
        "skeleton_image": array_to_base64_png(skeleton_vis, mode="L"),
        "overlay_image": array_to_base64_png(overlay_rgb, mode="RGB"),
        "road_coverage_percentage": road_percentage,
        "breaks_count": breaks_count,
    }
