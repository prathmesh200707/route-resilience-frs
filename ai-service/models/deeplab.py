import torch
import torch.nn as nn
import segmentation_models_pytorch as smp


class DeepLab(nn.Module):
    """
    DeepLabV3+ with EfficientNet-B4 encoder via segmentation-models-pytorch.
    Encoder weights frozen for first 5 epochs, then unfrozen for fine-tuning.
    """
    def __init__(
        self,
        n_channels: int = 3,
        n_classes: int = 1,
        bilinear: bool = False,
        encoder_weights: str = "imagenet",
        freeze_encoder: bool = True,
    ):
        super().__init__()
        self.n_channels = n_channels
        self.n_classes = n_classes

        self.model = smp.DeepLabV3Plus(
            encoder_name="efficientnet-b4",
            encoder_weights=encoder_weights,
            in_channels=n_channels,
            classes=n_classes,
            activation=None,
        )

        if freeze_encoder:
            self.freeze_encoder()

    def freeze_encoder(self):
        for param in self.model.encoder.parameters():
            param.requires_grad = False

    def unfreeze_encoder(self):
        for param in self.model.encoder.parameters():
            param.requires_grad = True

    def forward(self, x):
        return self.model(x)


def _sanity_check():
    import torch
    dummy = torch.randn(1, 3, 512, 512)
    model = DeepLab()
    model.eval()
    with torch.no_grad():
        out = model(dummy)
    print(f'Sanity check output shape: {out.shape}')

if __name__ == '__main__':
    _sanity_check()
