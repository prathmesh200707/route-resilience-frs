"""
Prepare DeepGlobe Road Extraction Dataset for DeepLabV3+ training.

Reads from:  data/archive/train/ (6,226 satellite + mask pairs)
Outputs to:  data/train_rgb/ (80%) and data/val_rgb/ (20%)
"""

import os
import random
from PIL import Image

SOURCE_DIR = os.path.join('data', 'archive', 'train')
TRAIN_DIR = os.path.join('data', 'train_rgb')
VAL_DIR = os.path.join('data', 'val_rgb')
IMG_SIZE = (512, 512)
TRAIN_RATIO = 0.8
SEED = 42

random.seed(SEED)


def binarize_mask(mask: Image.Image) -> Image.Image:
    gray = mask.convert('L')
    return gray.point(lambda x: 1 if x > 127 else 0, 'L')


def main():
    all_files = sorted(os.listdir(SOURCE_DIR))
    sat_files = [f for f in all_files if f.endswith('_sat.jpg')]

    pairs = []
    for sat in sat_files:
        mask = sat.replace('_sat.jpg', '_mask.png')
        sat_path = os.path.join(SOURCE_DIR, sat)
        mask_path = os.path.join(SOURCE_DIR, mask)
        if os.path.exists(mask_path):
            pairs.append((sat, mask))

    random.shuffle(pairs)
    split_idx = int(len(pairs) * TRAIN_RATIO)
    train_pairs = pairs[:split_idx]
    val_pairs = pairs[split_idx:]

    print(f'Total pairs found: {len(pairs)}')
    print(f'Train: {len(train_pairs)}, Val: {len(val_pairs)}')

    for split_name, split_pairs, out_dir in [
        ('train', train_pairs, TRAIN_DIR),
        ('val', val_pairs, VAL_DIR),
    ]:
        img_out = os.path.join(out_dir, 'images')
        mask_out = os.path.join(out_dir, 'masks')
        os.makedirs(img_out, exist_ok=True)
        os.makedirs(mask_out, exist_ok=True)

        for i, (sat_name, mask_name) in enumerate(split_pairs):
            img_id = sat_name.replace('_sat.jpg', '')

            img = Image.open(os.path.join(SOURCE_DIR, sat_name)).convert('RGB')
            img = img.resize(IMG_SIZE, Image.BILINEAR)
            img.save(os.path.join(img_out, f'{img_id}.png'))

            mask = Image.open(os.path.join(SOURCE_DIR, mask_name)).convert('RGB')
            mask = mask.resize(IMG_SIZE, Image.NEAREST)
            mask = binarize_mask(mask)
            mask.save(os.path.join(mask_out, f'{img_id}.png'))

            if (i + 1) % 500 == 0:
                print(f'  [{split_name}] {i + 1}/{len(split_pairs)} done')

        print(f'[{split_name}] Saved {len(split_pairs)} pairs to {out_dir}')


if __name__ == '__main__':
    main()
