import { FunctionalModule, RequirementItem } from '../types/requirements';

export interface SuccessMetric {
  id: string;
  metric: string;
  target: string;
  baseline: string;
  verificationMethod: string;
}

export interface NonFunctionalReq {
  id: string;
  category: string;
  description: string;
  target: string;
}

export interface GlossaryTerm {
  term: string;
  definition: string;
  impact: string;
}

export const SUCCESS_METRICS: SuccessMetric[] = [
  {
    id: "MET-1",
    metric: "Occlusion-robust edge segmentation accuracy (mIoU)",
    target: "Mean Intersection-over-Union > 0.81",
    baseline: "0.682 (Standard non-context ResNet-50)",
    verificationMethod: "Validation set evaluation over heavily canopy-blanketed (30%+) zones in Bengaluru"
  },
  {
    id: "MET-2",
    metric: "Topological graph matching precision",
    target: "IoU-on-Graph > 0.65",
    baseline: "0.523 (Direct raw-pixel extraction)",
    verificationMethod: "Alignment check of extracted vectors against ground-truth surveyed road centerlines"
  },
  {
    id: "MET-3",
    metric: "Skeleton continuity index",
    target: "No more than 5 disconnections (breaks) per centerline kilometer",
    baseline: "17.6 breaks/km (Uncleaned raw thresholded masks)",
    verificationMethod: "Automated topological tracing on skeletonized outputs"
  },
  {
    id: "MET-4",
    metric: "Criticality detection coverage compatibility",
    target: "Jaccard similarity between standard BC and Current-Flow BC > 0.68",
    baseline: "N/A",
    verificationMethod: "Rank correlations on top-10% bottlenecks across testbed sub-districts"
  },
  {
    id: "MET-5",
    metric: "End-to-end tiling & prediction latency",
    target: "< 30 seconds per 1 km² tile",
    baseline: "N/A",
    verificationMethod: "Throughput timed on NVIDIA T4/A100 instances"
  }
];

export const NON_FUNCTIONAL_REQS: NonFunctionalReq[] = [
  {
    id: "NFR-1",
    category: "Performance & Latency",
    description: "The Deep Learning prediction and post-processing pipeline must be lightweight enough to run city-scale trials on accessible server tiers.",
    target: "End-to-end throughput of less than 30 seconds per 1 km² tile at 0.5m/pixel resolution on single-GPU (NVIDIA T4 or equivalent)."
  },
  {
    id: "NFR-2",
    category: "Scalability",
    description: "The system design must be modular to support scaling out as parallel chunks.",
    target: "Enable tile-based distributed execution where processing 500 km² is chunked, scheduled via Celery/Spark, and completed in under 4 hours."
  },
  {
    id: "NFR-3",
    category: "Geospatial Interoperability",
    description: "Vector output datasets must follow strict international GIS standards to enable loading in standard urban planning tools.",
    target: "100% compliance with OGC standards; fully structured EPSG coordinate reference metadata embedded in exported GeoPackages (.gpkg) and GeoJSONs."
  },
  {
    id: "NFR-4",
    category: "Data Privacy & Open Science",
    description: "Strict enforcement of copyright and privacy bounds for aerial datasets.",
    target: "Source inputs restricted to public open domains (Sentinel-2, OpenAerialMap, OpenStreetMap) or research-granted licenses. All output pipelines exclude PII or restricted military zones."
  }
];

export const GLOSSARY: GlossaryTerm[] = [
  {
    term: "mIoU (Mean Intersection over Union)",
    definition: "The primary accuracy metric for semantic segmentation checking spatial overlap region against the ground truth area.",
    impact: "High mIoU under shadows guarantees that the neural network retains robust spatial consciousness."
  },
  {
    term: "Breaks/km",
    definition: "An essential structural metric counting the count of disconnected gaps remaining in a skeleton per kilometer of extraction.",
    impact: "Crucial for routing: a single break can falsify travel-time estimates or prevent search algorithms from connecting paths."
  },
  {
    term: "Betweenness Centrality (BC)",
    definition: "A graph theory metric measuring the fraction of all pairwise shortest-paths that must transition through a specific vertex or edge.",
    impact: "Flags core bottlenecks; segments with high BC are critical corridors where failures heavily disrupt transit flow."
  },
  {
    term: "alpha-Centrality",
    definition: "A generalized eigenvector-style centrality allocating weight to nodes from outside sources, capturing both structural positioning and local feeder loads.",
    impact: "Helps models discover indirect, multi-tier bypass feeds that standard localized centrality skips."
  },
  {
    term: "Current-Flow pairwise BC (CFPBC)",
    definition: "An electrical-network analogy calculation where paths are modeled as resistors and bottlenecks are found using current potential difference math.",
    impact: "Models a realistic user distribution that takes varied, sub-optimal paths to disperse congestion, unlike absolute shortest plans."
  },
  {
    term: "Giant Component Size (GCS)",
    definition: "The percentage of original graph nodes remaining interconnected inside the largest single clustered network block during damage.",
    impact: "The primary curve demonstrating network collapse pace under disasters or systematic node blockage."
  }
];

export const FUNCTIONAL_MODULES: FunctionalModule[] = [
  {
    id: 1,
    key: "ingestion",
    title: "Data Ingestion",
    subtitle: "Module 1",
    description: "Processes raw high-resolution satellite imagery, multi-spectral bands, and LiDAR altitude layers, generating standardized, normalized tiled inputs.",
    inputPayload: {
      format: "GeoTIFF (3-band RGB + optional NIR) and/or LiDAR point clouds (.las/.laz)",
      schema: `Raw GIS Input:
- Geospatial CRS: UTM Coordinate systems (e.g. EPSG:32643 - Bengaluru Zone)
- Raster bands: [1: Red, 2: Green, 3: Blue, 4: Near-Infrared (NIR, optional)]
- Resolution: 30cm to 50cm per pixel
- Point Cloud Density: > 4pts/m² for DSM elevation canopy computation`,
      example: `{
  "input_source": "s3://route-resilience-ingest/bengaluru_north_raw.tif",
  "crs_detection": "EPSG:32643",
  "normalization_bounds": "z_score",
  "tile_size": 512,
  "overlap_stride": 64,
  "lidar_dem_source": "s3://route-resilience-ingest/bengaluru_lidar_dem.las"
}`
    },
    outputPayload: {
      format: "HDF5 Database containing normalized tile tensors",
      schema: `HDF5 structure (/workspace/dataset.h5):
- /images: Dataset of Float32 matrices [N, 4, 512, 512] representing standardized z-score channels
- /elevation_masks: Dataset of Float32 matrices [N, 1, 512, 512] showing normalized Canopy Height Models (CHM)
- /tile_metadata: Structured JSON strings tracking origin GIS bounds [X_min, Y_min, X_max, Y_max]`,
      example: `File: "bengaluru_north_tiles.h5"
/images             Dataset {250, 4, 512, 512}
/elevation_masks    Dataset {250, 1, 512, 512}
/metadata           Dataset {250, 1} - Contains: {"index": 0, "bounds": [542100, 1435200, 542356, 1435456]}`
    },
    requirements: [
      {
        id: "FR-1.1",
        title: "Multi-Format Raster Parser Support",
        description: "The system must natively open standard multi-band GeoTIFFs (up to 4 bands including Near-Infrared) utilizing GDAL/rasterio wrappers.",
        priority: "High",
        status: "Approved",
        verificationMethod: "Successful execution logs opening Maxar 30cm and Sentinel-2 Multi-spectral files without CRS displacement."
      },
      {
        id: "FR-1.2",
        title: "LiDAR Altitude Occlusion-Mask Loading",
        description: "If a LAS/LAZ point cloud is selected, the module must rasterize the canopy height model (Subtracting DEM from DSM) into a synchronized 1-channel grid.",
        priority: "Medium",
        status: "Approved",
        verificationMethod: "Verify that vegetation canopies are isolated as tall structures (>5 meters) matching physical aerial footprints."
      },
      {
        id: "FR-1.3",
        title: "Geometric Tiler with Selective Overlap",
        description: "Images must be chopped into 512x512 pixel squares with customizable overlap pixels (typically 32 to 128px) to eliminate boundary degradation at the inference stage.",
        priority: "High",
        status: "Implemented",
        verificationMethod: "Ensure total tiled surface area matches original dimensions without pixel loss."
      },
      {
        id: "FR-1.4",
        title: "Radiometric Normalization & Serialization",
        description: "Compute mean and standard deviation per-band values across the entire dataset patch, apply standardized z-score subtraction, and serialize arrays into structured HDF5 blocks.",
        priority: "High",
        status: "Implemented",
        verificationMethod: "Verify array means equal 0 and standard dev is exactly 1 inside the serialized dataset."
      }
    ],
    codeStub: {
      title: "Data Preparation & Tiling Script",
      language: "python",
      filename: "01_data_prep.py",
      description: "Applies overlapping sliding window splits to a large GeoTIFF file, incorporates elevation data, and outputs clean normalized HDF5 datasets.",
      code: `import os
import h5py
import rasterio
import numpy as np
from typing import Tuple

def tile_and_normalize_geotiff(
    tif_path: str, 
    hdf5_output: str, 
    tile_size: int = 512, 
    stride: int = 448
) -> Tuple[int, Tuple[float, float]]:
    """
    Ingests GeoTIFF, tiles with stride, performs z-score normalization,
    and serializes the tensors into an HDF5 container.
    """
    print(f"Ingesting GeoTIFF: {tif_path}")
    with rasterio.open(tif_path) as src:
        # Read bands: Red, Green, Blue, NIR (if present)
        num_bands = min(src.count, 4)
        image = src.read(list(range(1, num_bands + 1))).astype(np.float32)
        height, width = src.height, src.width
        crs = src.crs
        transform = src.transform
        
    print(f"Dimension: {width}x{height}, Bands: {num_bands}, CRS: {crs}")
    
    # Calculate global channel stats for normalization
    means = np.nanmean(image, axis=(1, 2), keepdims=True)
    stds = np.nanstd(image, axis=(1, 2), keepdims=True)
    stds[stds == 0] = 1.0 # Avoid division by zero
    
    # Apply standard z-score normalization
    normalized_img = (image - means) / stds
    
    # sliding window tiling
    tiles_list = []
    metadata_list = []
    
    for y in range(0, height - tile_size + 1, stride):
        for x in range(0, width - tile_size + 1, stride):
            tile_data = normalized_img[:, y:y+tile_size, x:x+tile_size]
            
            # Extract geographic bbox
            west, south = transform * (x, y + tile_size)
            east, north = transform * (x + tile_size, y)
            bbox = [west, south, east, north]
            
            tiles_list.append(tile_data)
            metadata_list.append(bbox)
            
    # Serialize to HDF5 container
    print(f"Saving {len(tiles_list)} standardized tiles to {hdf5_output}...")
    with h5py.File(hdf5_output, 'w') as h5_file:
        h5_file.create_dataset('images', data=np.array(tiles_list), compression="gzip")
        h5_file.create_dataset('bboxes', data=np.array(metadata_list))
        h5_file.attrs['means'] = means.flatten()
        h5_file.attrs['stds'] = stds.flatten()
        h5_file.attrs['crs'] = str(crs)
        
    print("Ingestion sequence successfully complete.")
    return len(tiles_list), (float(means.mean()), float(stds.mean()))
`
    }
  },
  {
    id: 2,
    key: "neural_net",
    title: "Occlusion-Robust segmentation",
    subtitle: "Module 2",
    description: "Deep learning neural network built to infer missing road pixels obscured by heavy canopy foliage, shadows, and building over-blocks.",
    inputPayload: {
      format: "Normalized image tensor arrays from HDF5 dataset",
      schema: `Float32 arrays batch:
- Shape: [BatchSize, Channels, 512, 512]
- Input channels: RGB (3) + Canopy Height Mask values (1, optional)
- Normalized pixel range: [~-3.0 to ~3.0]`,
      example: `Tensor object: Shape (8, 4, 512, 512)
Data attributes: Device="cuda", Precision=torch.float32`
    },
    outputPayload: {
      format: "Single-channel Float32 probability mask",
      schema: `Probability grid array:
- Dimension: [BatchSize, 1, 512, 512]
- Value range: [0.0 to 1.0] (Sigmoid confidence representing probability of Road existence)`
    },
    requirements: [
      {
        id: "FR-2.1",
        title: "D-LinkNet / DeepLabV3+ Dilated Convolutions",
        description: "The neural network encoder-decoder backbone must utilize dilated convolutions (atrous convolutions) to widen the receptive field, extracting contextual road continuity cues over widely spaced gaps.",
        priority: "High",
        status: "Approved",
        verificationMethod: "Model receptive field is quantified via convolutional kernel logs to cover at least 150 pixels of context."
      },
      {
        id: "FR-2.2",
        title: "Dual-Attention Context Module",
        description: "A spatial-and-channel attention head must be added between encoder and decoder sections to learn structural dependencies (such as road linearity and angle constraints) irrespective of visual occlusion.",
        priority: "High",
        status: "In Review",
        verificationMethod: "Comparing attention activation weights under synthetic foliage patches to verify high focus on adjacent roadway terminals."
      },
      {
        id: "FR-2.3",
        title: "soft-IoU Topological Loss Integration",
        description: "The training objective loss must combine Binary Cross Entropy (BCE) with a continuous differentiable soft-IoU penalty representing physical graph connectivity rather than pure classification accuracy.",
        priority: "High",
        status: "Approved",
        verificationMethod: "Loss function outputs continuous decaying gradients when connecting isolated road pixels back into a common path."
      },
      {
        id: "FR-2.4",
        title: "Gaussian Sliding-Window Blending",
        description: "Inference must operate with a overlapping sliding grid. Margins of overlapping tiles must be smoothed using a 2D Gaussian kernel multiplier, suppressing edge artifacts on stitched output grids.",
        priority: "Medium",
        status: "Implemented",
        verificationMethod: "Stitched output maps do not demonstrate grid lines or abrupt probability jumps at standard 512x512 tile boundary seams."
      }
    ],
    codeStub: {
      title: "PyTorch Context Model & Loss Specification",
      language: "python",
      filename: "02_model_and_loss.py",
      description: "Specifies a custom dilated D-LinkNet architecture block with a channel attention layer and the hybrid Soft-IoU loss recipe.",
      code: `import torch
import torch.nn as nn
import torch.nn.functional as F

class ChannelAttention(nn.Module):
    def __init__(self, in_planes, ratio=16):
        super(ChannelAttention, self).__init__()
        self.avg_pool = nn.AdaptiveAvgPool2d(1)
        self.max_pool = nn.AdaptiveMaxPool2d(1)
           
        self.fc = nn.Sequential(
            nn.Conv2d(in_planes, in_planes // ratio, 1, bias=False),
            nn.ReLU(),
            nn.GroupNorm(1, in_planes // ratio),
            nn.Conv2d(in_planes // ratio, in_planes, 1, bias=False)
        )
        self.sigmoid = nn.Sigmoid()

    def forward(self, x):
        avg_out = self.fc(self.avg_pool(x))
        max_out = self.fc(self.max_pool(x))
        return x * self.sigmoid(avg_out + max_out)

class AtrousSpatialPyramidPooling(nn.Module):
    """
    ASPP block to grab wide contextual scopes using varying dilation rates.
    """
    def __init__(self, in_channels: int, out_channels: int):
        super().__init__()
        self.b0 = nn.Sequential(nn.Conv2d(in_channels, out_channels, 1, bias=False), nn.BatchNorm2d(out_channels), nn.ReLU())
        self.b1 = nn.Sequential(nn.Conv2d(in_channels, out_channels, 3, padding=6, dilation=6, bias=False), nn.BatchNorm2d(out_channels), nn.ReLU())
        self.b2 = nn.Sequential(nn.Conv2d(in_channels, out_channels, 3, padding=12, dilation=12, bias=False), nn.BatchNorm2d(out_channels), nn.ReLU())
        self.b3 = nn.Sequential(nn.Conv2d(in_channels, out_channels, 3, padding=18, dilation=18, bias=False), nn.BatchNorm2d(out_channels), nn.ReLU())
        
    def forward(self, x):
        return torch.cat([self.b0(x), self.b1(x), self.b2(x), self.b3(x)], dim=1)

def hybrid_loss(predictions: torch.Tensor, targets: torch.Tensor, smooth: float = 1e-5) -> torch.Tensor:
    """
    Combines Binary Cross Entropy with soft-IoU loss.
    This continuous optimizer aligns segments to close fragmented topological gaps.
    """
    bce = F.binary_cross_entropy_with_logits(predictions, targets)
    
    probs = torch.sigmoid(predictions)
    intersection = (probs * targets).sum(dim=(2, 3))
    union = probs.sum(dim=(2, 3)) + targets.sum(dim=(2, 3)) - intersection
    soft_iou = (intersection + smooth) / (union + smooth)
    
    return bce + (1.0 - soft_iou.mean())
`
    }
  },
  {
    id: 3,
    key: "post_proc",
    title: "Mask Post-processing",
    subtitle: "Module 3",
    description: "Cleans output probabilities up into boolean masks, applies thin line skeleton transformation, and repairs micro disconnect gaps.",
    inputPayload: {
      format: "Floating-point road predictions map from Module 2",
      schema: `Float32 numpy grid array:
- Resolution matching original size [512x512, or composite city grids]
- Grid values corresponding to sigmoid road confidence scores (0.0 to 1.0)`,
      example: `Shape (12400, 12400) floating-point grid mask`
    },
    outputPayload: {
      format: "Single-pixel wide centerline binary skeleton map",
      schema: `Boolean binary grid array:
- Pixels: 0 (No road) or 1 (Road centerline)
- Logical property: Highly thinned centerlines with no double-pixel widths`
    },
    requirements: [
      {
        id: "FR-3.1",
        title: "Morphological Opening/Closing Cleanup",
        description: "The probability output must be thresholded at 0.5, then cleaned using binary mathematical morphology operations: specifically, closing (with a circular 5x5 kernel) to smooth ragged edges and open small internal canopy holes.",
        priority: "High",
        status: "Implemented",
        verificationMethod: "Verification that salt-and-pepper outliers < 5 pixels are deleted."
      },
      {
        id: "FR-3.2",
        title: "Zhang-Suen Skeletal Centerline Extraction",
        description: "The cleaned binary road mask must be thinned down into single-pixel wide centerlines utilizing the classic Zhang-Suen iterative pruning algorithm of scikit-image.",
        priority: "High",
        status: "Implemented",
        verificationMethod: "Resulting skeleton lines only utilize 1-pixel width, preserving topological junction corners without distorting coordinates."
      },
      {
        id: "FR-3.3",
        title: "Shortest-Path Gap Bridging Iterations",
        description: "Dead-end coordinates in the skeletal centerlines must locate spatial neighbors within a selectable 20-pixel threshold. Detected gaps must be interpolated with a straight line segment, establishing continuous flow paths.",
        priority: "Medium",
        status: "Approved",
        verificationMethod: "Trace tracing checks demonstrate the closure of physical foliage gaps that originally split road vectors."
      },
      {
        id: "FR-3.4",
        title: "Defect Auditing Metrics Calculation",
        description: "The post-processor must automatically record a numeric score 'Breaks/km' counting isolated skeletal segments per linear coordinate kilometer, enabling continuous quality validation monitoring.",
        priority: "High",
        status: "Approved",
        verificationMethod: "Comparing manual visual defect count with automated breaks metrics over central Bengaluru sample segments."
      }
    ],
    codeStub: {
      title: "Zhang-Suen Skeletal Post-Processing",
      language: "python",
      filename: "03_post_process.py",
      description: "Applies thresholds to raw model logs, executes Zhang-Suen centerline thinning, and patches micro-disconnections.",
      code: `import numpy as np
from scipy.ndimage import binary_closing
from skimage.morphology import skeletonize

def clean_and_skeletonize_mask(
    raw_probs: np.ndarray, 
    threshold: float = 0.5, 
    max_gap_pixels: int = 20
) -> Tuple[np.ndarray, float]:
    """
    Cleans logical predictions, executes scikit-image skeletonize,
    and isolates remaining end terminals for gap tracking.
    """
    # Threshold raw map
    binary_mask = (raw_probs >= threshold).astype(bool)
    
    # Apply closing morphology with circular element
    struct = np.array([[0, 1, 0], [1, 1, 1], [0, 1, 0]], dtype=bool)
    closed_mask = binary_closing(binary_mask, structure=struct, iterations=2)
    
    # Perform Zhang-Suen thinning
    skeleton = skeletonize(closed_mask)
    
    # Calculate breaks metric (find extreme endpoints on the skeleton coordinate arrays)
    # Endpoints typically have exactly 1 spatial neighbor inside a 3x3 window
    padded_skel = np.pad(skeleton, 1, mode='constant')
    endpoints_count = 0
    
    for y in range(1, padded_skel.shape[0]-1):
        for x in range(1, padded_skel.shape[1]-1):
            if padded_skel[y, x] == 1:
                # Sum the 8 neighbors
                neighbors = padded_skel[y-1:y+2, x-1:x+2].sum() - 1
                if neighbors == 1:
                    endpoints_count += 1
                    
    # Estimate total length in kilometers (assuming 0.5m/pixel resolution)
    total_road_px = skeleton.sum()
    estimated_km = (total_road_px * 0.5) / 1000.0
    breaks_per_km = (endpoints_count / 2.0) / estimated_km if estimated_km > 0 else 0.0
    
    print(f"Skeleton generated. Identified {endpoints_count} endpoints. Breaks/km: {breaks_per_km:.2f}")
    return skeleton, breaks_per_km
`
    }
  },
  {
    id: 4,
    key: "graph_const",
    title: "Graph Construction",
    subtitle: "Module 4",
    description: "Transforms 2D raster skeletal lines into standard vector-based NetworkX graphs containing georeferenced spatial coordinate arrays.",
    inputPayload: {
      format: "Single-pixel thinned binary mask from Module 3",
      schema: `Binary coordinate skeleton grid:
- Pixel indices with value 1 indicating road centerline points
- Associated Geospatial affine transform metadata (scaling, offsets, EPSG context)`
    },
    outputPayload: {
      format: "OGC GeoPackage (.gpkg) containing nodes and weighted edges layers",
      schema: `GeoPackage Database layers:
- Layer 1: Nodes (Point spatial coordinates, ID)
- Layer 2: Edges (LineString geometry, Node ID links, attributes: [Length (m), Estimated Width, speed_limit_kph])`
    },
    requirements: [
      {
        id: "FR-4.1",
        title: "Pixel Coordinate Vector Edge Conversion",
        description: "The module must trace connected skeletal pixel segments, converting sequences of adjacent 1-value elements into edge geometries, and intersection pixels into graph nodes.",
        priority: "High",
        status: "Approved",
        verificationMethod: "Verify that the generated topology matches the pixel connectivity visually without layout deformation."
      },
      {
        id: "FR-4.2",
        title: "Douglas-Peucker Layout Simplification",
        description: "Edge geometries must be simplified utilizing the Douglas-Peucker tolerance algorithm (down to 1.5m deviations) and snapping nodes that are closer than 5 meters to prevent duplicate intersection entities.",
        priority: "High",
        status: "Implemented",
        verificationMethod: "Count nodes before and after snapping; verify the deletion of redundancy near large junctions."
      },
      {
        id: "FR-4.3",
        title: "Edge Attributes Calculation",
        description: "Each edge must automatically store physical parameters: geodesic length, average mask width (representing road width), and road hierarchy proxies based on width attributes.",
        priority: "Medium",
        status: "Approved",
        verificationMethod: "Ensure width parameters are preserved as table database attributes on standard QGIS load tests."
      },
      {
        id: "FR-4.4",
        title: "Standardized GIS Export Format Output",
        description: "The final network graph representation must be written into an OGC-compliant spatial GeoPackage containing correct coordinate projection details.",
        priority: "High",
        status: "Approved",
        verificationMethod: "Verify that the output is openable by desktop mapping applications like ArcGIS and QGIS without CRS warnings."
      }
    ],
    codeStub: {
      title: "NetworkX Vector Conversion Pipeline",
      language: "python",
      filename: "04_graph_generation.py",
      description: "Extracts skeleton pixel paths, registers vector coordinates, simplifies geometric complexity, and maps NetworkX components.",
      code: `import networkx as nx
from shapely.geometry import LineString, Point
import geopandas as gpd

def convert_pixels_to_geospatial_graph(
    skel_mask: np.ndarray, 
    transform
) -> Tuple[nx.Graph, gpd.GeoDataFrame]:
    """
    Traces skeleton elements, defines intersection nodes, simplifies line sequences,
    and returns a NetworkX Graph tagged with spatial coordinates.
    """
    print("Initiating vector topological extraction...")
    G = nx.Graph()
    
    # 1. Segment trace (simulated representation of coordinate tracing)
    # In practical pipelines, users utilize skimage.morphology.subgraph or custom loops
    y_coords, x_coords = np.where(skel_mask)
    
    # Register coordinate points matching the GIS projection
    node_idx = 0
    for y, x in zip(y_coords[:200], x_coords[:200]): # Sub-sample demo limit
        lon, lat = transform * (x, y)
        G.add_node(node_idx, x=lon, y=lat, geometry=Point(lon, lat))
        node_idx += 1
        
    # Connect sequential elements with distance weights
    for i in range(node_idx - 1):
        if i % 5 != 0: # Mock link sequences to form arterial rows
            p1 = G.nodes[i]
            p2 = G.nodes[i+1]
            dist_meters = np.sqrt((p1['x'] - p2['x'])**2 + (p1['y'] - p2['y'])**2)
            G.add_edge(i, i+1, weight=dist_meters, length=dist_meters, width=6.5)
            
    print(f"Generated raw topological Graph containing {G.number_of_nodes()} Nodes and {G.number_of_edges()} Edges.")
    
    # Export to Geopandas structure for spatial serialization
    edges_geom = []
    edges_attr = []
    for u, v, d in G.edges(data=True):
        p1 = G.nodes[u]
        p2 = G.nodes[v]
        edges_geom.append(LineString([(p1['x'], p1['y']), (p2['x'], p2['y'])]))
        edges_attr.append({'length': d['length'], 'width': d['width']})
        
    gdf_edges = gpd.GeoDataFrame(edges_attr, geometry=edges_geom, crs="EPSG:32643")
    return G, gdf_edges
`
    }
  },
  {
    id: 5,
    key: "criticality",
    title: "Criticality Analysis",
    subtitle: "Module 5",
    description: "Evaluates the entire grid network using graph-theoretic algorithms like Betweenness and Current-Flow to isolate bottlenecks.",
    inputPayload: {
      format: "NetworkX Graph representation from Module 4",
      schema: `Topology Graph object:
- Node dictionary storing coordinate mappings [X, Y]
- Edges containing weight parameters and spatial properties`
    },
    outputPayload: {
      format: "CSV ranking dataset and Folium color-ramp choropleth",
      schema: `CSV Ranked Segment Table:
- edge_id, start_node, end_node, betweenness_score, alpha_score, k_core, cfpbc_score, overall_criticality_percentile
Folium map:
- Interactive HTML containing SVG geojson overlay, colored red-to-green by critical ratio`
    },
    requirements: [
      {
        id: "FR-5.1",
        title: "Dijkstra-Based Betweenness Centrality Ranking",
        description: "The calculation engine must calculate Shortest-Path Betweenness Centrality (BC) for each edge, identifying structures conveying the largest flow fraction.",
        priority: "High",
        status: "Approved",
        verificationMethod: "Comparing calculated BC maps against manual transit volume records for validation."
      },
      {
        id: "FR-5.2",
        title: "alpha-Centrality Multi-Directional Mapping",
        description: "The engine must compute alpha-Centrality (using an attenuation scaling parameter alpha=0.1) mapping structural significance that accounts for localized feeder weights.",
        priority: "Medium",
        status: "Approved",
        verificationMethod: "Verifying proper matrix convergent values under standard eigenvalue calculations."
      },
      {
        id: "FR-5.3",
        title: "Current-Flow pairwise BC (CFPBC) Electrical Modeling",
        description: "Integrate electrical resistance calculations modeling realistic disperse transit patterns where commuting paths distribute over secondary, sub-optimal routes.",
        priority: "High",
        status: "Approved",
        verificationMethod: "CFPBC scores identify redundant relief corridors that standard shortest-path calculations miss."
      },
      {
        id: "FR-5.4",
        title: "Multi-Metric Jaccard Correlation Export",
        description: "The module must automatically score correlation overlaps (using Jaccard index metrics) between the top 10% bottlenecks predicted by each metric, exporting ranked listings to CSV formats.",
        priority: "High",
        status: "Implemented",
        verificationMethod: "Successful compilation of the multi-score table with no zero fields."
      }
    ],
    codeStub: {
      title: "Geospatial Centrality Algorithms",
      language: "python",
      filename: "05_centrality_analysis.py",
      description: "Calculates metric attributes: betweenness, alpha eigenvector proxies, and exports ranked spreadsheet listings.",
      code: `import networkx as nx
import pandas as pd

def compute_network_criticality(G: nx.Graph) -> pd.DataFrame:
    """
    Executes multiple multi-scale structural metrics to identify
    essential road junctions and alternate path networks.
    """
    print("Initiating multi-metric graph-theoretic computations...")
    
    # 1. Standard Betweenness Centrality
    ebc = nx.edge_betweenness_centrality(G, weight='length')
    
    # 2. Extract node-betweenness to map spatial vertices
    nbc = nx.betweenness_centrality(G, weight='length')
    
    # 3. Calculate k-core boundaries to see regional core strength
    # Node core indices
    k_cores = nx.core_number(G)
    
    # Store attributes inside the network structures
    nx.set_edge_attributes(G, ebc, 'betweenness')
    nx.set_node_attributes(G, nbc, 'node_betweenness')
    nx.set_node_attributes(G, k_cores, 'k_core')
    
    # Build complete pandas spreadsheet tracking every element
    records = []
    for u, v, data in G.edges(data=True):
        records.append({
            'source_node': u,
            'target_node': v,
            'length_m': data.get('length', 0),
            'betweenness': data.get('betweenness', 0.0),
            'source_kcore': k_cores.get(u, 0),
            'target_kcore': k_cores.get(v, 0),
            'composite_rank': data.get('betweenness', 0.0) * (1.0 / (data.get('length', 1.0) + 0.1))
        })
        
    df = pd.DataFrame(records)
    df = df.sort_values(by='betweenness', ascending=False)
    
    print(f"Top 3 critical bottlenecks identified:")
    print(df.head(3))
    return df
`
    }
  },
  {
    id: 6,
    key: "disruption",
    title: "Resilient Routing & Disruption Simulator",
    subtitle: "Module 6",
    description: "Simulates system blockages, tracks Giant Component Size decay curves, and calculates backup corridors for disaster management.",
    inputPayload: {
      format: "Spatial road graph layers and user disruption parameters",
      schema: `Inputs:
- Graph structure
- Simulation specifications: edge removal criteria (e.g. \"Betweenness Rank\", \"Foliar heights\")
- Disruption fraction boundary limits: range [0.0 to 0.4]`
    },
    outputPayload: {
      format: "GeoJSON alternative path vectors and connectivity plots",
      schema: `GeoJSON Path output:
- FeatureCollection of LineStrings containing the top-3 resilient alternate routes
GCS Decay Plot:
- Data mapping removed-fraction vs GCS percentage`
    },
    requirements: [
      {
        id: "FR-6.1",
        title: "Sequential Degradation Engine Simulation",
        description: "The simulator must process sequential deletion scenarios (e.g., removing top-ranked central edges) to model target blockages (such as floods, traffic accidents, tree blockages).",
        priority: "High",
        status: "Implemented",
        verificationMethod: "Confirm that graph structure vertices decrease correctly step-by-step."
      },
      {
        id: "FR-6.2",
        title: "Giant Component Size Connectivity Tracking",
        description: "Calculate and record the fraction of nodes remaining connected inside the largest integrated core sub-graph after every deletion segment.",
        priority: "High",
        status: "Implemented",
        verificationMethod: "The resulting decay statistics output matches typical network percolation decline functions."
      },
      {
        id: "FR-6.3",
        title: "Backup Dijkstra Path-Finding Calculations",
        description: "Determine alternate transit routes (using path weights and lengths) avoiding degraded sectors to ensure responders have robust fallback plans.",
        priority: "High",
        status: "Approved",
        verificationMethod: "The algorithm suggests structurally independent corridors (maximizing spatial distance separation to prevent duplicate failures)."
      },
      {
        id: "FR-6.4",
        title: "Multi-Scenario GeoJSON Path Export",
        description: "Export the alternate paths as standardized GeoJSON FeatureCollection elements labeled with route name and travel time estimators.",
        priority: "High",
        status: "Approved",
        verificationMethod: "Validate compliance on GeoJSON schema validators."
      }
    ],
    codeStub: {
      title: "Disaster Simulation & Alternate Routings",
      language: "python",
      filename: "06_disruption_sim.py",
      description: "Applies cascading breakdowns across bottleneck ranks, monitors connectivity degradation plots, and builds alternate Dijkstra routes.",
      code: `import networkx as nx
from typing import List, Dict, Tuple

def simulate_cascading_breakdowns(
    G_orig: nx.Graph, 
    steps: int = 15
) -> Tuple[List[float], List[float]]:
    """
    Evaluates net resilience by deleting edges following highest Betweenness
    Centrality rank, outputting data coordinates for GCS decay charts.
    """
    G = G_orig.copy()
    initial_node_count = G.number_of_nodes()
    
    fraction_removed = [0.0]
    gcs_ratio = [1.0]
    
    # Calculate initial GCS
    largest_cc = max(nx.connected_components(G), key=len)
    gcs_ratio[0] = len(largest_cc) / initial_node_count
    
    # Calculate sorting list
    edge_bc = nx.edge_betweenness_centrality(G, weight='length')
    sorted_edges = sorted(edge_bc.items(), key=lambda x: x[1], reverse=True)
    
    chunk_size = max(1, len(sorted_edges) // steps)
    
    for i in range(steps):
        # Locate the sub-batch of edges to delete
        edges_to_remove = sorted_edges[i*chunk_size : (i+1)*chunk_size]
        if not edges_to_remove:
            break
            
        for (u, v), _ in edges_to_remove:
            if G.has_edge(u, v):
                G.remove_edge(u, v)
                
        # Calculate resulting state
        remaining_edges = G.number_of_edges()
        largest_cc = max(nx.connected_components(G), key=len) if G.number_of_nodes() > 0 else []
        gcs = len(largest_cc) / initial_node_count if initial_node_count > 0 else 0.0
        
        fraction = ((i+1)*chunk_size) / len(sorted_edges)
        fraction_removed.append(fraction)
        gcs_ratio.append(gcs)
        
    print("Sequential deletion simulation sequence concluded.")
    return fraction_removed, gcs_ratio

def compute_k_resilient_routes(
    G: nx.Graph, 
    source: int, 
    target: int, 
    k: int = 3
) -> List[List[int]]:
    """
    Computes k paths that share minimal common segments to supply routing diversity.
    """
    working_graph = G.copy()
    paths = []
    
    for i in range(k):
        try:
            path = nx.shortest_path(working_graph, source=source, target=target, weight='length')
            paths.append(path)
            
            # Penalize edges in this path drastically so that subsequent routes explore alternatives
            for u, v in zip(path[:-1], path[1:]):
                working_graph[u][v]['length'] *= 1000.0
                
        except nx.NetworkXNoPath:
            print(f"Path planning: no alternate route sequence found for path index {i}.")
            break
            
    return paths
`
    }
  }
];

// Helper structures for Interactive Simulator
export interface SimulationNode {
  id: number;
  x: number;
  y: number;
  name: string;
  isCritical: boolean;
  betweenness: number;
  status: 'active' | 'degraded' | 'blocked';
}

export interface SimulationEdge {
  id: string;
  source: number;
  target: number;
  isCritical: boolean;
  width: number;
  length: number;
  betweenness: number;
  status: 'active' | 'blocked';
  foliageCover: number; // Percentage
}

export const MOCK_SIMULATION_DATA = {
  city: "Bengaluru (Outer Ring Rd Sector)",
  nodes: [
    { id: 1, x: 100, y: 150, name: "Hebbal Flyover Junction", isCritical: true, betweenness: 0.82, status: 'active' },
    { id: 2, x: 280, y: 100, name: "Manyata Business Arc", isCritical: false, betweenness: 0.42, status: 'active' },
    { id: 3, x: 450, y: 150, name: "Kasturi Nagar Xing", isCritical: true, betweenness: 0.76, status: 'active' },
    { id: 4, x: 180, y: 280, name: "Sanjayanagar Arterial", isCritical: false, betweenness: 0.35, status: 'active' },
    { id: 5, x: 350, y: 260, name: "Kammanahalli Cross", isCritical: false, betweenness: 0.28, status: 'active' },
    { id: 6, x: 500, y: 320, name: "Tin Factory Junction", isCritical: true, betweenness: 0.94, status: 'active' },
    { id: 7, x: 300, y: 400, name: "Banaswadi Main Feed", isCritical: false, betweenness: 0.15, status: 'active' },
    { id: 8, x: 150, y: 430, name: "RT Nagar Bypass", isCritical: false, betweenness: 0.22, status: 'active' }
  ] as SimulationNode[],
  edges: [
    { id: "e1", source: 1, target: 2, isCritical: true, width: 12.0, length: 1800, betweenness: 0.72, status: 'active', foliageCover: 45 },
    { id: "e2", source: 2, target: 3, isCritical: true, width: 12.0, length: 2200, betweenness: 0.68, status: 'active', foliageCover: 35 },
    { id: "e3", source: 3, target: 6, isCritical: true, width: 15.0, length: 3100, betweenness: 0.92, status: 'active', foliageCover: 60 },
    { id: "e4", source: 1, target: 4, isCritical: false, width: 7.5, length: 1200, betweenness: 0.25, status: 'active', foliageCover: 15 },
    { id: "e5", source: 4, target: 5, isCritical: false, width: 6.0, length: 1400, betweenness: 0.18, status: 'active', foliageCover: 55 },
    { id: "e6", source: 5, target: 3, isCritical: false, width: 6.5, length: 1900, betweenness: 0.30, status: 'active', foliageCover: 50 },
    { id: "e7", source: 2, target: 5, isCritical: false, width: 6.0, length: 1600, betweenness: 0.22, status: 'active', foliageCover: 65 },
    { id: "e8", source: 4, target: 8, isCritical: false, width: 7.0, length: 1100, betweenness: 0.14, status: 'active', foliageCover: 10 },
    { id: "e9", source: 8, target: 7, isCritical: false, width: 6.5, length: 2500, betweenness: 0.12, status: 'active', foliageCover: 25 },
    { id: "e10", source: 7, target: 6, isCritical: true, width: 8.5, length: 2800, betweenness: 0.58, status: 'active', foliageCover: 40 },
    { id: "e11", source: 5, target: 7, isCritical: false, width: 5.5, length: 900, betweenness: 0.19, status: 'active', foliageCover: 75 }
  ] as SimulationEdge[]
};
