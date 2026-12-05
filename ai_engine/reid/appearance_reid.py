import logging
from dataclasses import dataclass
from pathlib import Path
from typing import List, Optional, Tuple

import cv2
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

from ai_engine.detection.yolo_detector import YoloDetector

logger = logging.getLogger("aidcam.reid")


@dataclass
class ImageQualityResult:
    score: float
    label: str  # High | Medium | Low
    width: int
    height: int
    sharpness: float
    brightness: float
    acceptable: bool
    reason: str


def assess_image_quality(bgr_img: np.ndarray) -> ImageQualityResult:
    """Evaluates resolution, sharpness, brightness, and contrast for Re-ID suitability."""
    if bgr_img is None or bgr_img.size == 0:
        return ImageQualityResult(0.0, "Low", 0, 0, 0.0, 0.0, False, "Empty or unreadable image.")

    h, w = bgr_img.shape[:2]
    gray = cv2.cvtColor(bgr_img, cv2.COLOR_BGR2GRAY)
    sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    brightness = float(np.mean(gray))
    contrast = float(np.std(gray))

    res_score = min(1.0, (w * h) / (64.0 * 128.0))
    sharp_score = min(1.0, sharpness / 120.0)
    bright_penalty = 1.0 - min(1.0, abs(brightness - 128.0) / 128.0)
    contrast_score = min(1.0, contrast / 45.0)

    score = round(
        0.35 * res_score + 0.30 * sharp_score + 0.20 * bright_penalty + 0.15 * contrast_score,
        3,
    )
    if w < 24 or h < 42:
        return ImageQualityResult(
            score, "Low", w, h, sharpness, brightness, False, "Person crop resolution too small."
        )
    if score >= 0.68:
        label = "High"
    elif score >= 0.40:
        label = "Medium"
    else:
        label = "Low"
    return ImageQualityResult(score, label, w, h, sharpness, brightness, True, "OK")


class OSNetLiteBlock(nn.Module):
    """Multi-scale omni-style convolutional block over non-facial body silhouettes."""

    def __init__(self, in_ch: int = 3, out_ch: int = 32) -> None:
        super().__init__()
        torch.manual_seed(42)
        self.branch1 = nn.Conv2d(in_ch, out_ch // 2, kernel_size=1, bias=False)
        self.branch3 = nn.Conv2d(in_ch, out_ch // 2, kernel_size=3, padding=1, bias=False)
        self.pool = nn.AdaptiveAvgPool2d((4, 2))  # 4 vertical body stripes x 2 horizontal halves
        for p in self.parameters():
            p.requires_grad_(False)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        f1 = F.relu(self.branch1(x))
        f3 = F.relu(self.branch3(x))
        merged = torch.cat([f1, f3], dim=1)
        pooled = self.pool(merged)
        return pooled.flatten(start_dim=1)


class AppearanceReIDEngine:
    """
    Non-facial appearance-based person Re-Identification engine.
    Explicitly excludes the top head/face region (upper 22%) and encodes torso/leg
    clothing appearance, color/texture statistics, and PyTorch multi-scale features.
    Never performs facial recognition or biometric identity claims.
    """

    def __init__(self, weights_dir: Optional[Path] = None) -> None:
        self.weights_dir = weights_dir
        self._detector: Optional[YoloDetector] = None
        self._conv_encoder = OSNetLiteBlock(in_ch=3, out_ch=32)
        self._conv_encoder.eval()

    def _get_person_detector(self) -> YoloDetector:
        if self._detector is None:
            self._detector = YoloDetector(
                model_name="yolo11n.pt",
                device="auto",
                conf_threshold=0.30,
                target_classes=["person"],
                weights_dir=self.weights_dir,
            )
        return self._detector

    def locate_person_crop(self, bgr_img: np.ndarray) -> Tuple[np.ndarray, Optional[Tuple[float, float, float, float]]]:
        """Detects the primary person in a reference photograph via YOLO, or returns the full image."""
        dets = self._get_person_detector().detect_and_track(bgr_img, use_tracker=False)
        persons = [d for d in dets if d.class_name == "person"]
        if not persons:
            return bgr_img, None
        best = max(persons, key=lambda d: (d.bbox[2] - d.bbox[0]) * (d.bbox[3] - d.bbox[1]))
        h, w = bgr_img.shape[:2]
        x1 = max(0, int(best.bbox[0]))
        y1 = max(0, int(best.bbox[1]))
        x2 = min(w, int(best.bbox[2]))
        y2 = min(h, int(best.bbox[3]))
        if (x2 - x1) >= 24 and (y2 - y1) >= 42:
            return bgr_img[y1:y2, x1:x2], best.bbox
        return bgr_img, None

    @staticmethod
    def _strip_histogram(region: np.ndarray) -> np.ndarray:
        if region is None or region.size == 0:
            return np.zeros(48, dtype=np.float32)
        hsv = cv2.cvtColor(region, cv2.COLOR_BGR2HSV)
        hist_h = cv2.calcHist([hsv], [0], None, [18], [0, 180]).flatten()
        hist_s = cv2.calcHist([hsv], [1], None, [16], [0, 256]).flatten()
        hist_v = cv2.calcHist([hsv], [2], None, [14], [0, 256]).flatten()
        vec = np.concatenate([hist_h, hist_s, hist_v]).astype(np.float32)
        norm = np.linalg.norm(vec)
        return (vec / norm) if norm > 1e-8 else vec

    @staticmethod
    def _edge_orientation_hist(region: np.ndarray) -> np.ndarray:
        if region is None or region.size == 0:
            return np.zeros(16, dtype=np.float32)
        gray = cv2.cvtColor(region, cv2.COLOR_BGR2GRAY).astype(np.float32)
        gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
        gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
        mag = np.hypot(gx, gy)
        ang = (np.degrees(np.arctan2(gy, gx)) + 180.0) % 180.0
        hist, _ = np.histogram(ang, bins=16, range=(0.0, 180.0), weights=mag)
        vec = hist.astype(np.float32)
        norm = np.linalg.norm(vec)
        return (vec / norm) if norm > 1e-8 else vec

    def extract_appearance_embedding(self, person_crop: np.ndarray) -> List[float]:
        """
        Extracts a 100% non-facial appearance embedding from a person crop by masking out
        the top 22% (head/face) and combining upper/lower garment HSV histograms,
        fabric texture orientation, and PyTorch multi-scale spatial features.
        """
        if person_crop is None or person_crop.size == 0:
            raise ValueError("Cannot extract embedding from empty crop.")

        resized = cv2.resize(person_crop, (64, 128), interpolation=cv2.INTER_AREA)
        # Exclude top 22% head/face region explicitly
        body = resized[28:, :, :]  # rows 28..128 (height=100)
        upper_torso = body[:45, :, :]
        lower_body = body[45:, :, :]

        upper_hist = self._strip_histogram(upper_torso) * 1.4
        lower_hist = self._strip_histogram(lower_body) * 1.2
        texture_hist = self._edge_orientation_hist(body) * 0.6

        rgb = cv2.cvtColor(body, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
        tensor = torch.from_numpy(rgb).permute(2, 0, 1).unsqueeze(0)
        with torch.no_grad():
            conv_feat = self._conv_encoder(tensor).squeeze(0).numpy().astype(np.float32)
        conv_norm = np.linalg.norm(conv_feat)
        if conv_norm > 1e-8:
            conv_feat = (conv_feat / conv_norm) * 0.9

        combined = np.concatenate([upper_hist, lower_hist, texture_hist, conv_feat]).astype(np.float32)
        final_norm = np.linalg.norm(combined)
        if final_norm > 1e-8:
            combined = combined / final_norm
        return [round(float(x), 6) for x in combined.tolist()]

    @staticmethod
    def cosine_similarity(emb_a: List[float], emb_b: List[float]) -> float:
        if not emb_a or not emb_b or len(emb_a) != len(emb_b):
            return 0.0
        a = np.asarray(emb_a, dtype=np.float32)
        b = np.asarray(emb_b, dtype=np.float32)
        denom = float(np.linalg.norm(a) * np.linalg.norm(b))
        if denom <= 1e-8:
            return 0.0
        raw = float(np.dot(a, b) / denom)
        return round(max(0.0, min(1.0, raw)), 4)
