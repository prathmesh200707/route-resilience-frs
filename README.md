<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Route Resilience — DeepLabV3+ Road Extraction

Upload satellite imagery, run a PyTorch DeepLabV3+ model to segment roads (including occluded segments), view the extracted skeleton overlay, and download results.

## Prerequisites

- Node.js 18+
- Python 3.10+

## Run Locally

### 1. Install Node dependencies

```bash
npm install
```

### 2. Install Python dependencies

```bash
cd ai-service
pip install -r requirements.txt
```

### 3. (Optional) Add trained model weights

Place your checkpoint at:

```
ai-service/checkpoint/deeplab_road_segmentation.pth
```

Without trained weights the pipeline runs but output will not be accurate. Train with:

```bash
cd ai-service
python train.py
```

Training reads from `data/train_rgb/` (4,980 pairs) and `data/val_rgb/` (1,246 pairs). These are preprocessed from the raw DeepGlobe dataset via `prepare_data.py`.

### 4. Start both services

**Terminal 1 — DeepLabV3+ Python service (port 8000):**

```bash
npm run dev:ai
```

**Terminal 2 — React + Express (port 3000):**

```bash
npm run dev
```

Open http://localhost:3000

## Usage

1. Upload a satellite or aerial image (JPEG, PNG, TIFF, WebP)
2. DeepLabV3+ segments roads and extracts a 1-pixel skeleton
3. View overlay, skeleton-only, or binary mask
4. Adjust the threshold slider and re-run if needed
5. Download skeleton overlay, skeleton, or mask PNG

## API

| Endpoint | Description |
|----------|-------------|
| `GET /api/deeplab-status` | Check if Python DeepLabV3+ service is running |
| `POST /api/segment-roads` | Segment image `{ image: base64, threshold: 0.5 }` |

Python service (port 8000):

| Endpoint | Description |
|----------|-------------|
| `GET /api/health` | Service health + weights status |
| `POST /api/predict-road-base64` | JSON base64 inference |
| `POST /api/predict-road` | Multipart file upload |

## Environment

Copy `.env.example` to `.env.local`:

```
DEEPLAB_SERVICE_URL=http://localhost:8000
```
