import logging
import urllib.request
from pathlib import Path
from typing import Optional, Tuple

import cv2
import numpy as np

logger = logging.getLogger("aidcam.video.stream_capture")


class HttpMjpegCapture:
    """
    Single-connection HTTP MJPEG reader for ESP32-CAM (:81/stream) and IP cameras.
    Extracts JPEG frames by SOI/EOI markers and decodes via OpenCV cv2.imdecode.
    """

    def __init__(self, url: str, timeout: float = 5.0) -> None:
        self.url = url
        self.timeout = timeout
        self._resp = None
        self._buf = bytearray()
        self._opened = False
        self._open()

    def _open(self) -> None:
        try:
            req = urllib.request.Request(self.url, method="GET")
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            self._resp = opener.open(req, timeout=self.timeout)
            if 200 <= self._resp.status < 400:
                self._opened = True
            else:
                self.release()
        except Exception as exc:
            logger.debug("HTTP MJPEG open failed for %s: %s", self.url, exc)
            self.release()

    def isOpened(self) -> bool:
        return self._opened and self._resp is not None

    def read(self) -> Tuple[bool, Optional[np.ndarray]]:
        if not self.isOpened():
            return False, None

        try:
            while True:
                start = self._buf.find(b"\xff\xd8")
                if start != -1:
                    end = self._buf.find(b"\xff\xd9", start + 2)
                    if end != -1:
                        jpg_bytes = bytes(self._buf[start : end + 2])
                        del self._buf[: end + 2]
                        arr = np.frombuffer(jpg_bytes, dtype=np.uint8)
                        frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
                        if frame is not None and frame.size > 0:
                            return True, frame
                        continue
                    elif start > 0:
                        del self._buf[:start]

                chunk = self._resp.read(8192)
                if not chunk:
                    return False, None
                self._buf.extend(chunk)
                if len(self._buf) > 4 * 1024 * 1024:
                    # Prevent unbounded buffer growth on corrupted streams
                    del self._buf[:-65536]
        except Exception as exc:
            logger.debug("HTTP MJPEG read error on %s: %s", self.url, exc)
            return False, None

    def set(self, prop_id: int, value: float) -> bool:
        return False

    def release(self) -> None:
        self._opened = False
        if self._resp is not None:
            try:
                self._resp.close()
            except Exception:
                pass
            self._resp = None
        self._buf.clear()


def open_video_source(stream_url: str, timeout: float = 4.0):
    """
    Opens either an HTTP MJPEG stream (ESP32-CAM), RTSP stream, or local video file.
    Returns an object implementing isOpened(), read(), set(), release().
    """
    if stream_url.startswith(("http://", "https://")):
        mjpeg_cap = HttpMjpegCapture(stream_url, timeout=timeout)
        if mjpeg_cap.isOpened():
            return mjpeg_cap
        mjpeg_cap.release()
        return cv2.VideoCapture(stream_url)

    if not stream_url.startswith("rtsp://") and not Path(stream_url).exists():
        # Return an unopened capture cleanly
        return cv2.VideoCapture()

    return cv2.VideoCapture(stream_url)
