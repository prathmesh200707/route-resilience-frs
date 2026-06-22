
import os
import io
import time
import math
import random
import logging
import threading
import base64
import cv2
import numpy as np
import torch
import torch.optim as optim
import torch.nn as nn
from PIL import Image, ImageDraw
from models.deeplab import DeepLab
from utils.image_processing import (
    preprocess_image, postprocess_logits_to_results, clean_binary_mask,
    skeletonize_mask, bridge_skeleton_gaps, compose_overlay,
    resize_mask_to_original, array_to_base64_png, count_skeleton_breaks,
    count_intersections, compute_road_length_meters, _find_endpoints,
    connect_endpoints_shortest_path, _get_endpoint_direction,
    find_astar_path,
)


logger = logging.getLogger("road_recovery_ai")


class RoadSegmentationService:
    def __init__(self, weights_path: str = "checkpoint/deeplab_best.pth"):
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.weights_path = weights_path
        self.weights_loaded = False
        self.load_error = None  # store any load exception message
        logger.info(f"Initializing DeepLabV3+ Segmentation Service on device: {self.device}")

        self.model = DeepLab(n_channels=3, n_classes=1, bilinear=False)
        self.model.to(self.device)
        self._load_model_weights()
        self.model.eval()

    def _load_model_weights(self):
        if os.path.exists(self.weights_path):
            try:
                logger.info(f"Loading pre-trained checkpoint weights from {self.weights_path}...")
                state_dict = torch.load(self.weights_path, map_location=self.device)
                self.model.load_state_dict(state_dict)
                self.weights_loaded = True
                self.load_error = None
                logger.info("Weights successfully compiled and loaded.")
            except Exception as e:
                self.weights_loaded = False
                self.load_error = str(e)
                logger.error(f"Failed to load checkpoint file at {self.weights_path}: {e}", exc_info=True)
                logger.info("Falling back to random-initialized model for placeholder integration.")
        else:
            logger.warning(
                f"Checkpoint weight file not found at '{self.weights_path}'. "
                "Running with uninitialized weights — outputs will not be accurate until trained weights are provided."
            )

    def _detect_roads_cv(self, original_rgb):
        h, w = original_rgb.shape[:2]
        gray = cv2.cvtColor(original_rgb, cv2.COLOR_RGB2GRAY)
        blurred = cv2.GaussianBlur(gray, (5, 5), 0)

        lsd = cv2.createLineSegmentDetector()
        lines, _, _, _ = lsd.detect(blurred)

        min_len = max(30, min(w, h) // 10)

        mask = np.zeros((h, w), dtype=np.uint8)
        if lines is not None:
            for line in lines:
                x1, y1, x2, y2 = line[0]
                length = np.hypot(x2 - x1, y2 - y1)
                if length < min_len:
                    continue
                cv2.line(mask, (int(x1), int(y1)), (int(x2), int(y2)), 1, 2)

        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((3,3), np.uint8), iterations=2)
        mask = cv2.dilate(mask, np.ones((2,2)), iterations=1)
        return (mask > 0).astype(np.uint8)

    def _compute_optimal_threshold(self, original_rgb):
        gray = cv2.cvtColor(original_rgb, cv2.COLOR_RGB2GRAY)
        blurred = cv2.GaussianBlur(gray, (5, 5), 0)
        _, otsu = cv2.threshold(blurred, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        road_ratio = np.mean(otsu > 0)
        if road_ratio > 0.6:
            return 0.35
        elif road_ratio > 0.3:
            return 0.50
        else:
            return 0.65

    def _adaptive_threshold_from_logits(self, logits, base_thresh: float) -> float:
        """Pick threshold based on probability distribution — use percentile if model confidence is low."""
        probs = torch.sigmoid(logits).squeeze().detach().cpu().numpy()
        max_prob = float(probs.max())
        mean_prob = float(probs.mean())

        if max_prob < 0.01:
            # Model is essentially dead — return a very low threshold to extract any signal
            return 0.005
        elif max_prob < 0.1:
            # Low-confidence model — use 80th percentile of non-zero probs
            nonzero = probs[probs > 0]
            if len(nonzero) > 0:
                p80 = float(np.percentile(nonzero, 80))
                adaptive = max(p80 * 0.5, 0.005)
                logger.info(f"Adaptive threshold: max={max_prob:.4f}, p80={p80:.4f}, using={adaptive:.4f}")
                return adaptive
            return base_thresh
        elif max_prob < 0.3:
            # Moderate confidence — lower threshold slightly
            return max(base_thresh * 0.6, 0.1)
        else:
            return base_thresh

    def _generate_cv_result(self, original_rgb):
        binary_mask = self._detect_roads_cv(original_rgb)
        skeleton = skeletonize_mask(binary_mask)
        skeleton = bridge_skeleton_gaps(skeleton, max_gap=20)
        overlay_rgb = compose_overlay(original_rgb, skeleton)
        total_pixels = binary_mask.size
        road_pixels = int(np.sum(binary_mask > 0))
        road_percentage = round((road_pixels / total_pixels) * 100, 2)
        breaks_count = count_skeleton_breaks(skeleton)
        intersection_count = count_intersections(skeleton)
        total_road_length_m = compute_road_length_meters(skeleton)
        # Confidence heuristic for CV-only path
        confidence_score = round(min(95.0, max(10.0, road_percentage * 3.5)), 1)
        return {
            "road_mask": array_to_base64_png((binary_mask * 255).astype(np.uint8), mode="L"),
            "skeleton_image": array_to_base64_png((skeleton * 255).astype(np.uint8), mode="L"),
            "overlay_image": array_to_base64_png(overlay_rgb, mode="RGB"),
            "road_coverage_percentage": road_percentage,
            "breaks_count": breaks_count,
            "total_road_length_m": total_road_length_m,
            "intersection_count": intersection_count,
            "confidence_score": confidence_score,
        }

    def _generate_hybrid_result(self, logits, original_size, original_rgb, threshold):
        """DeepLabV3+ primary mask, light CV gap-fill only where model is uncertain."""
        from utils.image_processing import (
            postprocess_logits_to_results,
            _binary_mask_from_logits,
            clean_binary_mask,
            resize_mask_to_original,
            skeletonize_mask,
            bridge_skeleton_gaps,
            connect_endpoints_shortest_path,
            compose_overlay,
            array_to_base64_png,
            count_skeleton_breaks,
        )

        prob_map = torch.sigmoid(logits).squeeze(0).squeeze(0).detach().cpu().numpy()
        prob_map_resized = cv2.resize(prob_map, original_size, interpolation=cv2.INTER_LINEAR)
        # prob_map at model resolution for masking at model size
        prob_map_model = prob_map
        logger.info(f"prob_map shape: {prob_map.shape}, resized: {prob_map_resized.shape}")
        logger.info(f"prob_map stats: min={prob_map.min():.4f}, max={prob_map.max():.4f}, mean={prob_map.mean():.4f}")

        # Adaptive threshold: if max prob is very low, use percentile-based threshold
        max_prob = float(prob_map.max())
        if max_prob < 0.1:
            effective_thresh = min(threshold, max_prob * 0.5) if max_prob > 0 else threshold
            logger.info(f"Low-confidence model (max={max_prob:.4f}), adaptive threshold={effective_thresh:.4f}")
        else:
            effective_thresh = threshold

        binary_mask = _binary_mask_from_logits(logits, effective_thresh)
        binary_mask = clean_binary_mask(binary_mask)
        logger.info(f"binary_mask pixels: {binary_mask.sum()}")

        # Light CV gap-fill: only add LSD lines where model is uncertain
        cv_mask = self._detect_roads_cv(original_rgb)
        cv_mask = cv2.resize(cv_mask.astype(np.uint8), (binary_mask.shape[1], binary_mask.shape[0]), interpolation=cv2.INTER_NEAREST)

        # Use prob_map at model size (512x512) to compute uncertain regions — matches cv_mask shape
        uncertain_region = ((prob_map_model > 0.05) & (prob_map_model < effective_thresh)).astype(np.uint8)
        cv_fill = cv2.dilate(cv_mask, np.ones((2, 2), np.uint8), iterations=1)
        cv_fill = (cv_fill * uncertain_region).astype(np.uint8)

        combined = np.maximum(binary_mask, cv_fill)

        # Mild closing to connect thin gaps only
        close_kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
        combined = cv2.morphologyEx(combined, cv2.MORPH_CLOSE, close_kernel)

        combined = resize_mask_to_original(combined, original_size)
        logger.info(f"combined resized: {combined.shape}")

        skeleton = skeletonize_mask(combined)
        logger.info(f"skeleton pixels: {skeleton.sum()}")

        skeleton = bridge_skeleton_gaps(skeleton, prob_map_resized, max_gap=60)
        skeleton = bridge_skeleton_gaps(skeleton, prob_map_resized, max_gap=30)
        skeleton = connect_endpoints_shortest_path(skeleton, prob_map_resized, max_dist=40)

        overlay_rgb = compose_overlay(original_rgb, skeleton)

        total_pixels = combined.size
        road_pixels = int(np.sum(combined > 0))
        road_percentage = round((road_pixels / total_pixels) * 100, 2)
        breaks_count = count_skeleton_breaks(skeleton)
        intersection_count = count_intersections(skeleton)
        total_road_length_m = compute_road_length_meters(skeleton)

        # Confidence from mean DeepLabV3+ probability over skeleton pixels
        skel_ys, skel_xs = np.where(skeleton > 0)
        if len(skel_ys) > 0:
            h_pm, w_pm = prob_map_resized.shape
            skel_ys_c = np.clip(skel_ys, 0, h_pm - 1)
            skel_xs_c = np.clip(skel_xs, 0, w_pm - 1)
            confidence_score = round(float(prob_map_resized[skel_ys_c, skel_xs_c].mean()) * 100, 1)
        else:
            confidence_score = 0.0

        mask_vis = (combined * 255).astype(np.uint8)
        skeleton_vis = (skeleton * 255).astype(np.uint8)

        return {
            "road_mask": array_to_base64_png(mask_vis, mode="L"),
            "skeleton_image": array_to_base64_png(skeleton_vis, mode="L"),
            "overlay_image": array_to_base64_png(overlay_rgb, mode="RGB"),
            "road_coverage_percentage": road_percentage,
            "breaks_count": breaks_count,
            "total_road_length_m": total_road_length_m,
            "intersection_count": intersection_count,
            "confidence_score": confidence_score,
        }

    def _predict_tta(self, input_tensor: torch.Tensor) -> torch.Tensor:
        """Test-Time Augmentation: average predictions over flips/rotations."""
        logits_orig = self.model(input_tensor)
        logits_h = self.model(torch.flip(input_tensor, dims=[3]))
        logits_h = torch.flip(logits_h, dims=[3])
        logits_v = self.model(torch.flip(input_tensor, dims=[2]))
        logits_v = torch.flip(logits_v, dims=[2])
        logits_hv = self.model(torch.flip(input_tensor, dims=[2, 3]))
        logits_hv = torch.flip(logits_hv, dims=[2, 3])
        return (logits_orig + logits_h + logits_v + logits_hv) / 4.0

    def predict(self, raw_image_bytes: bytes, threshold: float = 0.5, threshold_mode: str = "auto") -> dict:
        start_time = time.time()

        try:
            input_tensor, original_size, original_rgb = preprocess_image(raw_image_bytes)
            input_tensor = input_tensor.to(self.device)

            auto_thresh = self._compute_optimal_threshold(original_rgb)

            if not self.weights_loaded:
                logger.warning(
                    f"DeepLab weights not loaded (error: {self.load_error}). Using CV fallback.")
                results = self._generate_cv_result(original_rgb)
                results["detection_method"] = "cv_fallback"
                results["fallback_reason"] = f"Weights not loaded: {self.load_error}"
            else:
                logger.info("Weights loaded — proceeding with DeepLab inference.")
                self.model.eval()
                with torch.no_grad():
                    logits = self._predict_tta(input_tensor)
                if threshold_mode == "manual":
                    model_thresh = threshold
                else:
                    model_thresh = self._adaptive_threshold_from_logits(logits, auto_thresh)
                results = self._generate_hybrid_result(logits, original_size, original_rgb, model_thresh)
                cov = results["road_coverage_percentage"]
                if cov < 0.5:
                    logger.warning(f"DeepLab output too sparse ({cov}% coverage) — using LSD fallback")
                    results = self._generate_cv_result(original_rgb)
                    results["detection_method"] = "lsd_fallback"
                else:
                    logger.info(f"DeepLabV3+ used (threshold={model_thresh}) — coverage {cov}%")
                    results["detection_method"] = "deeplab_hybrid"

            processing_time_ms = round((time.time() - start_time) * 1000, 2)

            logger.info(
                f"Processed in {processing_time_ms} ms. "
                f"Road coverage: {results['road_coverage_percentage']}%, "
                f"breaks: {results['breaks_count']}"
            )

            optimal_threshold = round(auto_thresh, 2)

            return {
                **results,
                "processing_time_ms": processing_time_ms,
                "weights_loaded": self.weights_loaded,
                "optimal_threshold": optimal_threshold,
                "threshold_mode": threshold_mode,
                "model_parameters": {
                    "device_target": str(self.device),
                    "threshold_limit": optimal_threshold,
                    "resolution": f"{original_size[0]}x{original_size[1]}",
                },
            }

        except Exception as e:
            logger.error(f"Inference error during segmentation pipeline: {e}", exc_info=True)
            raise e

    def fix_skeleton_breaks(self, raw_image_bytes: bytes, skeleton_b64: str, threshold: float = 0.5, threshold_mode: str = "auto", max_gap: int = 50) -> dict:
        """Fix broken skeleton segments using shortest-path interpolation."""
        start_time = time.time()

        try:
            input_tensor, original_size, original_rgb = preprocess_image(raw_image_bytes)

            # Decode provided skeleton
            skel_b64 = skeleton_b64
            if "," in skel_b64:
                skel_b64 = skel_b64.split(",", 1)[1]
            skeleton_bytes = base64.b64decode(skel_b64)
            skeleton_img = Image.open(io.BytesIO(skeleton_bytes)).convert('L')
            skeleton_img = skeleton_img.resize(original_size, Image.NEAREST)
            skeleton_orig = (np.array(skeleton_img) > 127).astype(np.uint8)

            if self.weights_loaded:
                input_tensor = input_tensor.to(self.device)
                self.model.eval()
                with torch.no_grad():
                    logits = self._predict_tta(input_tensor)
                prob_map = torch.sigmoid(logits).squeeze(0).squeeze(0).detach().cpu().numpy()
                prob_map_resized = cv2.resize(prob_map, original_size, interpolation=cv2.INTER_LINEAR)
            else:
                # CV-only mode: uniform probability map so path scorer selects by distance only
                logger.info("fix_skeleton_breaks: weights not loaded — using uniform prob map")
                prob_map_resized = np.full((original_size[1], original_size[0]), 0.7, dtype=np.float32)
            
            # Fix breaks on the provided skeleton — guided strategy
            skel_work = skeleton_orig.copy()
            
            # Pass 1: probability-guided shortest path
            skel_work = connect_endpoints_shortest_path(skel_work, prob_map_resized, max_dist=max_gap)
            
            # Pass 2: direction-aware gap bridging
            skel_work = bridge_skeleton_gaps(skel_work, prob_map_resized, max_gap=max_gap)
            
            # Pass 3: probability + direction guided — only connect if path follows high-prob road area
            remaining_endpoints = _find_endpoints(skel_work)
            logger.info(f"[Topology Recovery] Pass 3: Identified {len(remaining_endpoints)} remaining endpoints")
            if len(remaining_endpoints) >= 2 and prob_map_resized is not None:
                used = set()
                pm_h, pm_w = prob_map_resized.shape
                for i, (x1, y1) in enumerate(remaining_endpoints):
                    if (x1, y1) in used:
                        continue
                    # Get road direction at this endpoint
                    dx1, dy1 = _get_endpoint_direction(skel_work, x1, y1, lookback=15)
                    
                    best_j = None
                    best_score = float('inf')
                    best_path = None
                    
                    for j, (x2, y2) in enumerate(remaining_endpoints):
                        if i == j or (x2, y2) in used:
                            continue
                        d = np.hypot(x2 - x1, y2 - y1)
                        if d > max_gap or d < 5:
                            logger.info(f"  -> Pass 3: skipping {(x1, y1)} - {(x2, y2)}: dist={d:.2f}px outside [5, {max_gap}]")
                            continue
                        
                        # Direction from endpoint 1 toward endpoint 2
                        vx, vy = (x2 - x1) / d, (y2 - y1) / d
                        # Check alignment: endpoint 1's road direction should point toward endpoint 2
                        if dx1 != 0 or dy1 != 0:
                            alignment = abs(dx1 * vx + dy1 * vy)
                            if alignment < 0.5:
                                logger.info(f"  -> Pass 3: skipping {(x1, y1)} - {(x2, y2)}: alignment={alignment:.2f} < 0.5")
                                continue
                        
                        # Find A* path
                        path = find_astar_path(skel_work, prob_map_resized, (x1, y1), (x2, y2), max_gap)
                        if not path:
                            logger.info(f"  -> Pass 3: skipping {(x1, y1)} - {(x2, y2)}: No A* path found.")
                            continue
                        
                        # Compute metrics on the actual A* path
                        path_probs = [float(prob_map_resized[py, px]) for px, py in path]
                        avg_prob = np.mean(path_probs)
                        min_prob = np.min(path_probs)
                        strong_prob_ratio = np.mean([p > 0.3 for p in path_probs])
                        
                        logger.info(f"  -> Pass 3: A* path {(x1, y1)} - {(x2, y2)}: avg_prob={avg_prob:.2f}, min_prob={min_prob:.2f}, strong_ratio={strong_prob_ratio:.2f}")
                        
                        # Require strong road probability along the path
                        if avg_prob < 0.3:
                            logger.info(f"     Pass 3 Rejected: avg_prob={avg_prob:.2f} < 0.3")
                            continue
                        if min_prob < 0.1:
                            logger.info(f"     Pass 3 Rejected: min_prob={min_prob:.2f} < 0.1")
                            continue
                        if strong_prob_ratio < 0.5:
                            logger.info(f"     Pass 3 Rejected: strong_ratio={strong_prob_ratio:.2f} < 0.5")
                            continue
                            
                        # Check that the path doesn't overlap excessively with existing skeleton
                        overlap_with_skel = sum(1 for px, py in path if skel_work[py, px] > 0)
                        overlap_ratio = overlap_with_skel / len(path) if len(path) > 0 else 0
                        if overlap_ratio > 0.3:
                            logger.info(f"     Pass 3 Rejected: overlap_ratio={overlap_ratio:.2f} > 0.3")
                            continue
                        
                        score = len(path) / (avg_prob + 1e-6)
                        if score < best_score:
                            best_score = score
                            best_j = j
                            best_path = path
                    
                    if best_j is not None and best_path is not None:
                        logger.info(f"  ✅ [Pass 3 Connection Made]: {(x1, y1)} connects to {remaining_endpoints[best_j]} with path length {len(best_path)}")
                        for px, py in best_path:
                            skel_work[py, px] = 1
                        used.add((x1, y1))
                        used.add(remaining_endpoints[best_j])
            
            skeleton_fixed = skel_work
            
            # Find newly connected pixels (yellow) vs original (red broken)
            new_connections = (skeleton_fixed > skeleton_orig).astype(np.uint8)
            original_skeleton = skeleton_orig.astype(np.uint8)
            
            # Create colored overlay: red for remaining breaks, yellow for new connections, green for existing
            h, w = skeleton_fixed.shape
            fixed_overlay = np.zeros((h, w, 3), dtype=np.uint8)
            
            # Original skeleton in green
            fixed_overlay[original_skeleton == 1] = [0, 255, 0]
            # New connections in yellow
            fixed_overlay[new_connections == 1] = [255, 255, 0]
            
            # Highlight remaining broken endpoints in red
            fixed_endpoints = _find_endpoints(skeleton_fixed)
            for x, y in fixed_endpoints:
                cv2.circle(fixed_overlay, (x, y), 5, (255, 0, 0), -1)
            
            # Also create version showing original breaks in red
            breaks_overlay = np.zeros((h, w, 3), dtype=np.uint8)
            breaks_overlay[original_skeleton == 1] = [0, 255, 0]  # connected in green
            breaks_overlay[new_connections == 1] = [255, 0, 0]  # original breaks that were fixed in red
            
            # Combined: green = connected, red = remaining breaks, yellow = new connections
            combined_overlay = original_rgb.copy()
            # Draw original skeleton in green
            ys, xs = np.where(original_skeleton == 1)
            combined_overlay[ys, xs] = [0, 255, 0]
            # Draw new connections in yellow
            ys, xs = np.where(new_connections == 1)
            combined_overlay[ys, xs] = [255, 255, 0]
            
            # Highlight remaining broken endpoints in red
            for x, y in fixed_endpoints:
                cv2.circle(combined_overlay, (x, y), 5, (255, 0, 0), -1)
            
            # Also create a version highlighting breaks in red on original image
            breaks_highlight = original_rgb.copy()
            ys, xs = np.where(new_connections == 1)
            breaks_highlight[ys, xs] = [255, 0, 0]
            
            fixed_vis = (skeleton_fixed * 255).astype(np.uint8)
            orig_vis = (skeleton_orig * 255).astype(np.uint8)
            new_conn_vis = (new_connections * 255).astype(np.uint8)
            
            processing_time_ms = round((time.time() - start_time) * 1000, 2)
            
            breaks_before = count_skeleton_breaks(skeleton_orig)
            breaks_after = count_skeleton_breaks(skeleton_fixed)
            
            logger.info(f"Fixed breaks: {breaks_before} -> {breaks_after} in {processing_time_ms} ms")
            
            return {
                "skeleton_fixed": array_to_base64_png(fixed_vis, mode="L"),
                "skeleton_original": array_to_base64_png(orig_vis, mode="L"),
                "new_connections": array_to_base64_png(new_conn_vis, mode="L"),
                "fixed_overlay": array_to_base64_png(fixed_overlay, mode="RGB"),
                "breaks_highlight": array_to_base64_png(breaks_highlight, mode="RGB"),
                "combined_overlay": array_to_base64_png(combined_overlay, mode="RGB"),
                "breaks_before": breaks_before,
                "breaks_after": breaks_after,
                "processing_time_ms": processing_time_ms,
            }
            
        except Exception as e:
            logger.error(f"Fix breaks error: {e}", exc_info=True)
            raise e

    # ------------------------------------------------------------------ #
    #  Online correction: save pair + background fine-tune                #
    # ------------------------------------------------------------------ #

    _training_lock = threading.Lock()

    def train_on_new_pair(
        self,
        raw_image_bytes: bytes,
        raw_mask_bytes: bytes,
        steps: int = 50,
    ) -> dict:
        """Save a (image, mask) correction pair and launch background fine-tuning.

        Returns immediately; training runs in a daemon thread.
        If weights are not loaded, the pair is saved for future training but
        no fine-tuning is attempted.
        """
        # ---------- persist the pair ----------
        pairs_dir = os.path.join(os.path.dirname(__file__), "..", "data", "correction_pairs")
        os.makedirs(pairs_dir, exist_ok=True)
        stamp = int(time.time() * 1000)
        img_path  = os.path.join(pairs_dir, f"{stamp}_image.png")
        mask_path = os.path.join(pairs_dir, f"{stamp}_mask.png")

        Image.open(io.BytesIO(raw_image_bytes)).convert("RGB").save(img_path)
        Image.open(io.BytesIO(raw_mask_bytes)).convert("L").save(mask_path)
        logger.info(f"Correction pair saved: {img_path}")

        if not self.weights_loaded:
            logger.warning(
                "train_on_new_pair: model weights not loaded — pair saved, "
                "fine-tuning skipped until weights are provided."
            )
            return {"status": "pair_saved_no_weights", "pair_saved": True, "steps": 0}

        # ---------- background fine-tune ----------
        def _fine_tune():
            acquired = self._training_lock.acquire(blocking=False)
            if not acquired:
                logger.warning("Another fine-tune session is already running — skipping.")
                return
            try:
                logger.info(f"Starting online fine-tune for {steps} steps…")
                from utils.image_processing import MODEL_INPUT_SIZE, IMAGENET_MEAN, IMAGENET_STD
                import torchvision.transforms as T

                # Prepare image tensor
                preprocess_transform = T.Compose([
                    T.Resize(MODEL_INPUT_SIZE, interpolation=T.InterpolationMode.BILINEAR),
                    T.ToTensor(),
                    T.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
                ])
                img_pil  = Image.open(img_path).convert("RGB")
                mask_pil = Image.open(mask_path).convert("L")

                img_tensor = preprocess_transform(img_pil).unsqueeze(0).to(self.device)

                # Resize mask to model input size and binarise
                mask_arr = np.array(mask_pil.resize(MODEL_INPUT_SIZE, Image.NEAREST)) / 255.0
                mask_tensor = torch.from_numpy(mask_arr).float().unsqueeze(0).unsqueeze(0).to(self.device)

                criterion = nn.BCEWithLogitsLoss()
                optimizer = optim.Adam(self.model.parameters(), lr=1e-5)

                # Keep BatchNorm in eval mode (single-sample fine-tune needs running stats)
                self.model.train()
                for m in self.model.modules():
                    if isinstance(m, (nn.BatchNorm2d, nn.LayerNorm)):
                        m.eval()

                for step in range(1, steps + 1):
                    optimizer.zero_grad()
                    logits = self.model(img_tensor)
                    loss   = criterion(logits, mask_tensor)
                    loss.backward()
                    optimizer.step()
                    if step % 10 == 0:
                        logger.info(f"  Fine-tune step {step}/{steps}  loss={loss.item():.4f}")

                self.model.eval()

                # Persist updated weights
                torch.save(self.model.state_dict(), self.weights_path)
                logger.info(f"Fine-tune complete — weights saved to {self.weights_path}")

                # Hot-reload the updated weights into memory for immediate use
                self.model.load_state_dict(torch.load(self.weights_path, map_location=self.device))
                self.model.eval()
                logger.info("Model hot-reloaded with fine-tuned weights")

            except Exception as exc:
                logger.error(f"Background fine-tune failed: {exc}", exc_info=True)
            finally:
                self.model.eval()
                self._training_lock.release()

        thread = threading.Thread(target=_fine_tune, daemon=True, name="fine-tune")
        thread.start()

        return {"status": "training_started", "pair_saved": True, "steps": steps}
