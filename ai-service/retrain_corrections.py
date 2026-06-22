"""Retrain the DeepLabV3+ model on all saved correction pairs."""
import os, sys, glob, logging, torch
import torch.nn as nn
import torch.optim as optim
import numpy as np
from PIL import Image
import torchvision.transforms as T

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("retrain_corrections")

sys.path.insert(0, os.path.dirname(__file__))
from models.deeplab import DeepLab
from utils.image_processing import MODEL_INPUT_SIZE, IMAGENET_MEAN, IMAGENET_STD

device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
logger.info(f"Using device: {device}")

# Load model
model = DeepLab(n_channels=3, n_classes=1, bilinear=False)
weights_path = "checkpoint/deeplab_best.pth"
if os.path.exists(weights_path):
    state_dict = torch.load(weights_path, map_location=device)
    model.load_state_dict(state_dict)
    logger.info("Loaded existing weights.")
else:
    logger.warning("No existing weights found. Starting from scratch.")
model.to(device)

# Find all correction pairs
pairs_dir = os.path.join(os.path.dirname(__file__), "data", "correction_pairs")
image_files = sorted(glob.glob(os.path.join(pairs_dir, "*_image.png")))
pairs = []
for img_path in image_files:
    mask_path = img_path.replace("_image.png", "_mask.png")
    if os.path.exists(mask_path):
        pairs.append((img_path, mask_path))

logger.info(f"Found {len(pairs)} correction pairs.")

if not pairs:
    logger.info("No correction pairs to train on.")
    exit(0)

# Prepare transforms
preprocess_transform = T.Compose([
    T.Resize(MODEL_INPUT_SIZE, interpolation=T.InterpolationMode.BILINEAR),
    T.ToTensor(),
    T.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
])

# Train on all pairs
criterion = nn.BCEWithLogitsLoss()
optimizer = optim.Adam(model.parameters(), lr=1e-5)
steps_per_pair = 75

for idx, (img_path, mask_path) in enumerate(pairs):
    logger.info(f"Training on pair {idx+1}/{len(pairs)}: {os.path.basename(img_path)}")
    img_pil = Image.open(img_path).convert("RGB")
    mask_pil = Image.open(mask_path).convert("L")
    img_tensor = preprocess_transform(img_pil).unsqueeze(0).to(device)
    mask_arr = np.array(mask_pil.resize(MODEL_INPUT_SIZE, Image.NEAREST)) / 255.0
    mask_tensor = torch.from_numpy(mask_arr).float().unsqueeze(0).unsqueeze(0).to(device)

    model.train()
    for m in model.modules():
        if isinstance(m, (nn.BatchNorm2d, nn.LayerNorm)):
            m.eval()

    for step in range(1, steps_per_pair + 1):
        optimizer.zero_grad()
        logits = model(img_tensor)
        loss = criterion(logits, mask_tensor)
        loss.backward()
        optimizer.step()
        if step % 10 == 0:
            logger.info(f"  Step {step}/{steps_per_pair}  loss={loss.item():.4f}")

model.eval()
torch.save(model.state_dict(), weights_path)
logger.info(f"Final weights saved to {weights_path}")
print("RETRAIN_COMPLETE")
