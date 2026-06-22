import base64
import io
import logging
import math
from typing import Optional
from fastapi import APIRouter, File, UploadFile, Query, HTTPException, status
from pydantic import BaseModel, Field
import networkx as nx
from services.segmentation import RoadSegmentationService
from services.graph_extraction import extract_graph_from_skeleton

logger = logging.getLogger("road_recovery_ai")

router = APIRouter(
    prefix="/api",
    tags=["Segmentation Inference Pipeline"],
)

segmentation_service = RoadSegmentationService()

VALID_MIME_TYPES = ["image/jpeg", "image/png", "image/tiff", "image/webp"]
VALID_EXTENSIONS = [".jpg", ".jpeg", ".png", ".tif", ".tiff", ".webp"]


def _validate_image(filename: Optional[str], content_type: Optional[str]):
    name = (filename or "").lower()
    is_valid = any(ext in name for ext in VALID_EXTENSIONS) or (content_type or "") in VALID_MIME_TYPES
    if not is_valid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image format. Allowed: PNG, JPEG, GeoTIFF, WebP.",
        )


class RoadPredictionRequest(BaseModel):
    image: str = Field(..., description="Base64-encoded image (with or without data URL prefix)")
    threshold: float = Field(0.5, ge=0.0, le=1.0)
    threshold_mode: str = Field("auto", pattern=r"^(auto|manual)$")


class FixBreaksRequest(BaseModel):
    image: str = Field(..., description="Base64-encoded image (with or without data URL prefix)")
    skeleton: str = Field(..., description="Base64-encoded skeleton image")
    threshold: float = Field(0.5, ge=0.0, le=1.0)
    threshold_mode: str = Field("auto", pattern=r"^(auto|manual)$")
    max_gap: int = Field(50, ge=10, le=200)


class TrainOnPairRequest(BaseModel):
    image: str = Field(..., description="Base64-encoded satellite image (with or without data URL prefix)")
    mask: str = Field(..., description="Base64-encoded binary road mask drawn by the user")
    steps: int = Field(50, ge=1, le=500, description="Number of gradient steps for fine-tuning")


@router.get("/health", status_code=status.HTTP_200_OK)
async def health_check():
    return {
        "status": "healthy",
        "weights_loaded": segmentation_service.weights_loaded,
        "device": str(segmentation_service.device),
    }


@router.post(
    "/predict-road",
    status_code=status.HTTP_200_OK,
    summary="Segment satellite imagery and extract road skeleton",
)
async def predict_road(
    file: UploadFile = File(..., description="Satellite raster image (JPG, PNG, TIFF)"),
    threshold: float = Query(0.5, ge=0.0, le=1.0),
):
    content_type = file.content_type or ""
    _validate_image(file.filename, content_type)

    try:
        logger.info(f"Incoming request: filename={file.filename}")
        image_bytes = await file.read()
        return segmentation_service.predict(image_bytes, threshold=threshold)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to process image: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"AI inference pipeline failure: {str(e)}",
        )


@router.post(
    "/predict-road-base64",
    status_code=status.HTTP_200_OK,
    summary="Segment satellite imagery from base64 JSON payload",
)
async def predict_road_base64(request: RoadPredictionRequest):
    try:
        raw_b64 = request.image
        if "," in raw_b64:
            raw_b64 = raw_b64.split(",", 1)[1]
        image_bytes = base64.b64decode(raw_b64)
        if not image_bytes:
            raise HTTPException(status_code=400, detail="Empty image data.")
        return segmentation_service.predict(image_bytes, threshold=request.threshold, threshold_mode=request.threshold_mode)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Base64 prediction failed: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"AI inference pipeline failure: {str(e)}",
        )


@router.post(
    "/fix-breaks",
    status_code=status.HTTP_200_OK,
    summary="Connect broken skeleton segments using shortest-path interpolation",
)
async def fix_breaks(request: FixBreaksRequest):
    try:
        raw_b64 = request.image
        if "," in raw_b64:
            raw_b64 = raw_b64.split(",", 1)[1]
        image_bytes = base64.b64decode(raw_b64)
        if not image_bytes:
            raise HTTPException(status_code=400, detail="Empty image data.")
        return segmentation_service.fix_skeleton_breaks(image_bytes, request.skeleton, request.threshold, request.threshold_mode, request.max_gap)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Fix breaks failed: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"AI inference pipeline failure: {str(e)}",
        )


@router.post(
    "/train-on-pair",
    status_code=status.HTTP_200_OK,
    summary="Save a corrected (image, mask) pair and trigger background fine-tuning",
)
async def train_on_pair(request: TrainOnPairRequest):
    """Accepts a base64 satellite image and a base64 binary road mask drawn by
    the user, persists them to data/correction_pairs/, then starts a background
    fine-tune thread (if model weights are loaded) and returns immediately.
    """
    try:
        # Decode image
        raw_img_b64 = request.image
        if "," in raw_img_b64:
            raw_img_b64 = raw_img_b64.split(",", 1)[1]
        image_bytes = base64.b64decode(raw_img_b64)
        if not image_bytes:
            raise HTTPException(status_code=400, detail="Empty image data.")

        # Decode mask
        raw_mask_b64 = request.mask
        if "," in raw_mask_b64:
            raw_mask_b64 = raw_mask_b64.split(",", 1)[1]
        mask_bytes = base64.b64decode(raw_mask_b64)
        if not mask_bytes:
            raise HTTPException(status_code=400, detail="Empty mask data.")

        result = segmentation_service.train_on_new_pair(image_bytes, mask_bytes, steps=request.steps)
        return result
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"train_on_pair failed: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Training pipeline failure: {str(e)}",
        )


class ExtractGraphRequest(BaseModel):
    skeleton: str = Field(..., description="Base64-encoded skeleton image (with or without data URL prefix)")


@router.post(
    "/extract-graph",
    status_code=status.HTTP_200_OK,
    summary="Extract graph topology from skeleton image",
)
async def extract_graph(request: ExtractGraphRequest):
    """Takes a base64 skeleton image, extracts nodes (intersections/endpoints)
    and edges (road segments), returns a JSON graph."""
    try:
        raw_b64 = request.skeleton
        if "," in raw_b64:
            raw_b64 = raw_b64.split(",", 1)[1]
        skeleton_bytes = base64.b64decode(raw_b64)
        if not skeleton_bytes:
            raise HTTPException(status_code=400, detail="Empty skeleton data.")

        from PIL import Image
        import numpy as np
        import cv2

        img = Image.open(io.BytesIO(skeleton_bytes)).convert("L")
        skeleton_arr = np.array(img)
        binary = (skeleton_arr > 127).astype(np.uint8)

        graph = extract_graph_from_skeleton(binary, scale_factor=0.5)
        return graph
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Graph extraction failed: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Graph extraction failure: {str(e)}",
        )


class GraphNodeSchema(BaseModel):
    id: str
    x: float
    y: float
    type: Optional[str] = None
    degree: Optional[int] = None


class GraphEdgeSchema(BaseModel):
    source: str
    target: str
    weight: Optional[float] = None


class CriticalAnalysisRequest(BaseModel):
    nodes: list[GraphNodeSchema]
    edges: list[GraphEdgeSchema]


@router.post(
    "/graph/critical",
    status_code=status.HTTP_200_OK,
    summary="Compute edge betweenness centrality and classify critical roads",
)
async def analyze_graph_criticality(request: CriticalAnalysisRequest):
    try:
        logger.info(f"Incoming criticality request: nodes={len(request.nodes)}, edges={len(request.edges)}")
        
        G = nx.Graph()
        
        for node in request.nodes:
            G.add_node(node.id, x=node.x, y=node.y)
            
        for edge in request.edges:
            w = edge.weight if edge.weight is not None else 1.0
            G.add_edge(edge.source, edge.target, weight=w)
            
        total_edges = G.number_of_edges()
        if total_edges == 0:
            return []
            
        num_nodes = G.number_of_nodes()
        k = None
        if num_nodes > 300:
            k = 100
            logger.warning(f"Large graph ({num_nodes} nodes) detected. Using approximation (k={k}).")
            
        try:
            raw_scores = nx.edge_betweenness_centrality(G, k=k, weight='weight')
        except Exception as e:
            logger.error(f"Error calculating edge betweenness: {e}")
            raw_scores = {edge: 0.0 for edge in G.edges()}
            
        if raw_scores:
            max_score = max(raw_scores.values())
            min_score = min(raw_scores.values())
            denom = max_score - min_score
            
            normalized_scores = {}
            for edge, val in raw_scores.items():
                if denom > 0:
                    norm = (val - min_score) / denom
                else:
                    norm = 1.0 if max_score > 0 else 0.0
                normalized_scores[edge] = norm
        else:
            normalized_scores = {edge: 0.0 for edge in G.edges()}
            
        sorted_edges = sorted(normalized_scores.items(), key=lambda x: x[1], reverse=True)
        
        high_count = max(1, int(math.ceil(total_edges * 0.1)))
        med_count = max(1, int(math.ceil(total_edges * 0.2)))
        
        edge_tiers = {}
        for idx, (edge, score) in enumerate(sorted_edges):
            if idx < high_count:
                risk = "HIGH"
            elif idx < (high_count + med_count):
                risk = "MEDIUM"
            else:
                risk = "LOW"
            edge_tiers[edge] = risk
            
        top_edges = sorted_edges[:15]
        
        results = []
        for edge, score in top_edges:
            u, v = edge
            node_u = G.nodes[u]
            node_v = G.nodes[v]
            
            coords = [
                [node_u['y'], node_u['x']],
                [node_v['y'], node_v['x']]
            ]
            
            results.append({
                "road_id": f"{u}-{v}",
                "score": round(score, 4),
                "risk": edge_tiers[edge],
                "coordinates": coords
            })
            
        return results
        
    except Exception as e:
        logger.error(f"Criticality analysis failed: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Criticality analysis failure: {str(e)}",
        )


def get_connectivity_score(graph):
    n = graph.number_of_nodes()
    if n == 0:
        return 0.0, 0
    components = list(nx.connected_components(graph))
    largest_size = len(max(components, key=len))
    score = (largest_size / n) * 100
    return round(score, 1), len(components)


class SimulationRequest(BaseModel):
    nodes: list[GraphNodeSchema]
    edges: list[GraphEdgeSchema]
    removed_nodes: list[str] = Field(default_factory=list)
    removed_edges: list[str] = Field(default_factory=list)


@router.post(
    "/simulation/remove-road",
    status_code=status.HTTP_200_OK,
    summary="Simulate node/edge removal and calculate graph connectivity impact",
)
async def run_simulation(request: SimulationRequest):
    try:
        logger.info(f"Simulation run request: nodes={len(request.nodes)}, edges={len(request.edges)}, removing={len(request.removed_nodes)} nodes")
        
        G_before = nx.Graph()
        for node in request.nodes:
            G_before.add_node(node.id, x=node.x, y=node.y)
        for edge in request.edges:
            w = edge.weight if edge.weight is not None else 1.0
            G_before.add_edge(edge.source, edge.target, weight=w)
            
        conn_before, comps_before = get_connectivity_score(G_before)
        
        G_after = G_before.copy()
        for node_id in request.removed_nodes:
            if G_after.has_node(node_id):
                G_after.remove_node(node_id)
                
        for edge_str in request.removed_edges:
            if "-" in edge_str:
                parts = edge_str.split("-")
                if len(parts) == 2:
                    u, v = parts[0], parts[1]
                    if G_after.has_edge(u, v):
                        G_after.remove_edge(u, v)
                    elif G_after.has_edge(v, u):
                        G_after.remove_edge(v, u)
                        
        conn_after, comps_after = get_connectivity_score(G_after)
        
        components_list = list(nx.connected_components(G_after))
        components_list = sorted(components_list, key=len, reverse=True)
        
        node_components = {}
        for comp_idx, comp in enumerate(components_list):
            for node_id in comp:
                node_components[node_id] = comp_idx
                
        connectivity_change = round(conn_after - conn_before, 2)
        
        return {
            "before_connectivity": conn_before,
            "after_connectivity": conn_after,
            "connectivity_change": connectivity_change,
            "affected_node_count": len(request.removed_nodes),
            "disconnected_components": comps_after,
            "node_components": node_components
        }
        
    except Exception as e:
        logger.error(f"Simulation run failed: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Simulation failure: {str(e)}",
        )
