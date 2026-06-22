import os
import sys
import time
import torch
import torch.nn as nn
import torch.optim as optim
from torch.utils.data import Dataset, DataLoader
from PIL import Image
import numpy as np
import albumentations as A
from albumentations.pytorch import ToTensorV2
from models.deeplab import DeepLab
import segmentation_models_pytorch as smp

# Align with inference parameters
IMG_SIZE = 512
IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]


class SatelliteDataset(Dataset):
    def __init__(self, img_dir, mask_dir, is_train=False):
        self.img_dir = img_dir
        self.mask_dir = mask_dir
        self.images = sorted([
            f for f in os.listdir(img_dir)
            if f.endswith(('.png', '.jpg', '.jpeg'))
        ])
        
        # Train and validation transforms (Albumentations)
        self.train_transform = A.Compose([
            A.Resize(IMG_SIZE, IMG_SIZE),
            A.HorizontalFlip(p=0.5),
            A.VerticalFlip(p=0.5),
            A.Rotate(limit=15, p=0.5),
            A.RandomBrightnessContrast(brightness_limit=0.2, contrast_limit=0.2, p=0.5),
            A.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
            ToTensorV2()
        ])
        self.val_transform = A.Compose([
            A.Resize(IMG_SIZE, IMG_SIZE),
            A.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
            ToTensorV2()
        ])
        self.is_train = is_train

    def __len__(self):
        return len(self.images)

    def __getitem__(self, idx):
        f = self.images[idx]
        
        # Load satellite image
        img = Image.open(os.path.join(self.img_dir, f)).convert('RGB')
        
        # Load and process road centerline mask
        mask = Image.open(os.path.join(self.mask_dir, f)).convert('L')
        mask_arr = np.array(mask, dtype=np.float32)
        
        # Robust binarization handling: support both [0, 1] and [0, 255] source ranges
        if mask_arr.max() > 1.0:
            mask_arr = mask_arr / 255.0
        mask_arr = (mask_arr > 0.5).astype(np.float32)
        
        # Apply appropriate transform (train vs val)
        if self.is_train:
            augmented = self.train_transform(image=np.array(img), mask=mask_arr)
            img_tensor = augmented['image']
            mask_arr = augmented['mask']
        else:
            augmented = self.val_transform(image=np.array(img), mask=mask_arr)
            img_tensor = augmented['image']
            mask_arr = augmented['mask']
        
        mask_tensor = torch.tensor(mask_arr).unsqueeze(0)  # Shape: [1, 512, 512]
        
        return img_tensor, mask_tensor


class DiceBCELoss(nn.Module):
    def __init__(self, bce_weight=0.5):
        super().__init__()
        self.bce_weight = bce_weight
        self.bce = nn.BCEWithLogitsLoss()
        self.dice = smp.losses.DiceLoss(mode='binary', from_logits=True)

    def forward(self, pred, target):
        bce_loss = self.bce(pred, target)
        dice_loss = self.dice(pred, target)
        return self.bce_weight * bce_loss + (1 - self.bce_weight) * dice_loss


def compute_metrics(pred, target, threshold=0.5):
    """Compute Dice and IoU metrics for binary segmentations."""
    pred_sig = torch.sigmoid(pred)
    pred_bin = (pred_sig > threshold).float()
    
    intersection = (pred_bin * target).sum()
    total_pred = pred_bin.sum()
    total_target = target.sum()
    
    dice = (2. * intersection) / (total_pred + total_target + 1e-6)
    iou = intersection / (total_pred + total_target - intersection + 1e-6)
    
    return dice.item(), iou.item()


def main():
    try:
        # Detect execution device
        device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
        print(f'Training Configuration:')
        print(f'  - Device: {device}')
        print(f'  - Image Size: {IMG_SIZE}x{IMG_SIZE}')
        print(f'  - Normalization: ImageNet (Mean={IMAGENET_MEAN}, Std={IMAGENET_STD})')

        # Paths configuration
        train_img_dir = './data/train_rgb/images'
        train_mask_dir = './data/train_rgb/masks'
        val_img_dir = './data/val_rgb/images'
        val_mask_dir = './data/val_rgb/masks'
        checkpoint_dir = './checkpoint_512'
        models_checkpoint_dir = './checkpoint/models'
        
        os.makedirs(checkpoint_dir, exist_ok=True)
        os.makedirs(models_checkpoint_dir, exist_ok=True)

        # Initialize Datasets and Loaders
        print('\nLoading Datasets...')
        train_ds = SatelliteDataset(train_img_dir, train_mask_dir, is_train=True)
        val_ds = SatelliteDataset(val_img_dir, val_mask_dir, is_train=False)
        
        print(f'  - Training image-mask pairs loaded: {len(train_ds)}')
        print(f'  - Validation image-mask pairs loaded: {len(val_ds)}')

        # Initialize DeepLabV3+ Model (Uses frozen encoder for epoch 1-5, then fine-tunes)
        model = DeepLab(
            n_channels=3,
            n_classes=1,
            bilinear=False,
            freeze_encoder=True
        ).to(device)
        
        # Optimizer and Scheduler
        optimizer = optim.Adam(model.parameters(), lr=1e-4)
        scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(optimizer, mode='min', factor=0.5, patience=4)
        criterion = DiceBCELoss()

        # Resume from checkpoint if available
        last_ckpt_path = os.path.join(checkpoint_dir, 'deeplab_last.pth')
        if os.path.isfile(last_ckpt_path):
            ckpt = torch.load(last_ckpt_path, map_location=device)
            model.load_state_dict(ckpt['model_state'])
            optimizer.load_state_dict(ckpt['optimizer_state'])
            scheduler.load_state_dict(ckpt['scheduler_state'])
            start_epoch = ckpt['epoch'] + 1
            best_val_iou = ckpt.get('best_val_iou', 0.0)
            patience_counter = ckpt.get('patience_counter', 0)
            print(f"Resuming training from epoch {start_epoch}")
        else:
            start_epoch = 0
            best_val_iou = 0.0
            patience_counter = 0
            print("Starting fresh training run")

        epochs = 50  # Cap at 50
        batch_size = 4
        patience = 7
        best_epoch = 0
        
        print(f'\nStarting Training Pipeline (Max Epochs: {epochs}, Patience: {patience})...\n')
        
        epoch = start_epoch

        while epoch <= epochs:
            # Recreate loaders with current batch size
            train_dl = DataLoader(train_ds, batch_size=batch_size, shuffle=True, drop_last=False, num_workers=0)
            val_dl = DataLoader(val_ds, batch_size=batch_size, shuffle=False, drop_last=False, num_workers=0)
            
            epoch_start_time = time.time()
            
            # Unfreeze encoder parameters after epoch 5
            if epoch == 6:
                print('Unfreezing encoder for fine-tuning...')
                model.unfreeze_encoder()

            try:
                # --- Training Loop ---
                model.train()
                train_loss_sum = 0.0
                train_dice_sum = 0.0
                train_iou_sum = 0.0
                
                for batch_idx, (images, masks) in enumerate(train_dl):
                    images, masks = images.to(device), masks.to(device)
                    
                    optimizer.zero_grad()
                    outputs = model(images)
                    loss = criterion(outputs, masks)
                    loss.backward()
                    optimizer.step()
                    
                    train_loss_sum += loss.item()
                    dice, iou = compute_metrics(outputs, masks)
                    train_dice_sum += dice
                    train_iou_sum += iou
                    
                    # Print batch progress every 50 batches to reduce spam
                    if (batch_idx + 1) % 50 == 0 or (batch_idx + 1) == len(train_dl):
                        print(
                            f'Epoch [{epoch:02d}/{epochs:02d}] | '
                            f'Batch [{batch_idx + 1:04d}/{len(train_dl):04d}] | '
                            f'Train Loss: {loss.item():.5f} | '
                            f'Train mIoU: {iou:.5f}'
                        )

                avg_train_loss = train_loss_sum / len(train_dl)
                avg_train_dice = train_dice_sum / len(train_dl)
                avg_train_iou = train_iou_sum / len(train_dl)

                # --- Validation Loop ---
                model.eval()
                val_loss_sum = 0.0
                val_dice_sum = 0.0
                val_iou_sum = 0.0
                
                with torch.no_grad():
                    for val_images, val_masks in val_dl:
                        val_images, val_masks = val_images.to(device), val_masks.to(device)
                        val_outputs = model(val_images)
                        loss = criterion(val_outputs, val_masks)
                        
                        val_loss_sum += loss.item()
                        val_dice, val_iou = compute_metrics(val_outputs, val_masks)
                        val_dice_sum += val_dice
                        val_iou_sum += val_iou
                        
                avg_val_loss = val_loss_sum / len(val_dl)
                avg_val_dice = val_dice_sum / len(val_dl)
                avg_val_iou = val_iou_sum / len(val_dl)
                
                # Save last checkpoint for resume
                last_ckpt = {
                    'model_state': model.state_dict(),
                    'optimizer_state': optimizer.state_dict(),
                    'scheduler_state': scheduler.state_dict(),
                    'epoch': epoch,
                    'best_val_iou': best_val_iou,
                    'patience_counter': patience_counter
                }
                torch.save(last_ckpt, os.path.join(checkpoint_dir, 'deeplab_last.pth'))

                # Scheduler step after validation loss
                scheduler.step(avg_val_loss)
                # Print current LR
                current_lr = optimizer.param_groups[0]['lr']
                print(f'Current Learning Rate: {current_lr:.6f}')
                
                epoch_time = time.time() - epoch_start_time
                
                print(f'\n--- Epoch {epoch:02d} Summary (Time: {epoch_time:.1f}s) ---')
                print(f'  - Train Loss:      {avg_train_loss:.5f} | Train mIoU: {avg_train_iou:.5f}')
                print(f'  - Validation Loss: {avg_val_loss:.5f} | Validation mIoU: {avg_val_iou:.5f}')
                
                # Save epoch checkpoint
                checkpoint_file = os.path.join(checkpoint_dir, f'deeplab_epoch_{epoch}.pth')
                torch.save(model.state_dict(), checkpoint_file)
                print(f'--> Saved checkpoint: {checkpoint_file}')
                
                # Early stopping logic
                if avg_val_iou > best_val_iou:
                    best_val_iou = avg_val_iou
                    best_epoch = epoch
                    patience_counter = 0
                    best_file = os.path.join(checkpoint_dir, 'deeplab_best.pth')
                    torch.save(model.state_dict(), best_file)
                    print(f'--> New best mIoU! Saved {best_file}')
                else:
                    patience_counter += 1
                    print(f'--> No improvement in mIoU. Patience: {patience_counter}/{patience}')
                    
                print('-' * 45 + '\n')
                
                if patience_counter >= patience:
                    print(f'Early stopping triggered! No improvement for {patience} epochs.')
                    break
                    
                epoch += 1 # Advance to next epoch

            except torch.cuda.OutOfMemoryError:
                torch.cuda.empty_cache()
                if batch_size > 2:
                    batch_size = max(2, batch_size // 2)
                    print(f"\n[WARNING] CUDA OOM caught! Halving batch size to {batch_size} and restarting Epoch {epoch}...\n")
                else:
                    print(f"\n[FATAL] CUDA OOM even with batch size {batch_size}! Cannot train.")
                    raise
            except RuntimeError as e:
                if "out of memory" in str(e):
                    torch.cuda.empty_cache()
                    if batch_size > 2:
                        batch_size = max(2, batch_size // 2)
                        print(f"\n[WARNING] RuntimeError OOM caught! Halving batch size to {batch_size} and restarting Epoch {epoch}...\n")
                    else:
                        print(f"\n[FATAL] RuntimeError OOM even with batch size {batch_size}! Cannot train.")
                        raise
                else:
                    raise e
                    
        print(f'\nAI Model Training Completed successfully!')
        print(f'  - Best Validation mIoU: {best_val_iou:.5f} (achieved at Epoch {best_epoch})')
        
    except Exception as e:
        import traceback
        print("\n[ERROR] Training crashed with an exception:")
        traceback.print_exc()
        print("Note: Partial progress checkpoints are preserved in the checkpoint directory.")

if __name__ == '__main__':
    main()