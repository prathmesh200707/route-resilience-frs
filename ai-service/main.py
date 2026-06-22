import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from routes.predict import router as predict_router

# Define structured logger configurations
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s - %(message)s",
    handlers=[
        logging.StreamHandler()
    ]
)
logger = logging.getLogger("road_recovery_ai")

# Instantiate high performance FastAPI application
app = FastAPI(
    title="Road Recovery & Reconstruction AI Service",
    description=(
        "Microservice power unit performing geospatial computer-vision segmentation "
        "on multi-band satellite raster images (Sentinel-2, LANDSAT, High-Res commercial images)."
    ),
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc"
)

# Enable Cross-Origin Resource Sharing (CORS) to interface with Spring Boot & Angular Frontends easily
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # In production, lock down this setting to specific backend/UI coordinate scopes
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Bind modular routes
app.include_router(predict_router)

@app.get("/", tags=["System Status"])
async def root_health_check():
    """Server heartbeat monitoring check."""
    return {
        "status": "healthy",
        "service": "Road Segmentation AI Core",
        "engine": "PyTorch + DeepLabV3+",
        "endpoints": {
            "prediction": "/api/predict-road",
            "api_docs_swagger": "/docs",
            "api_docs_redoc": "/redoc"
        }
    }
