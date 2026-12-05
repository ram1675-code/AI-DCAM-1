import hashlib
import hmac
import os
from pathlib import Path
import pyaes

from app.core.config import get_settings


def _derive_keys() -> tuple[bytes, bytes]:
    cfg = get_settings()
    raw_secret = (cfg.VAULT_ENCRYPTION_KEY or cfg.SECRET_KEY).encode("utf-8")
    enc_key = hashlib.sha256(b"aidcam-vault-enc:" + raw_secret).digest()  # 32 bytes (AES-256)
    mac_key = hashlib.sha256(b"aidcam-vault-mac:" + raw_secret).digest()  # 32 bytes (HMAC-SHA256)
    return enc_key, mac_key


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _encrypt_bytes(plaintext: bytes) -> bytes:
    enc_key, mac_key = _derive_keys()
    iv = os.urandom(16)
    counter = pyaes.Counter(initial_value=int.from_bytes(iv, "big"))
    aes = pyaes.AESModeOfOperationCTR(enc_key, counter=counter)
    ciphertext = aes.encrypt(plaintext)
    tag = hmac.new(mac_key, iv + ciphertext, hashlib.sha256).digest()
    return iv + ciphertext + tag


def _decrypt_bytes(blob: bytes) -> bytes:
    if len(blob) < 48:
        raise ValueError("Corrupted encrypted evidence payload.")
    enc_key, mac_key = _derive_keys()
    iv = blob[:16]
    tag = blob[-32:]
    ciphertext = blob[16:-32]
    expected_tag = hmac.new(mac_key, iv + ciphertext, hashlib.sha256).digest()
    if not hmac.compare_digest(tag, expected_tag):
        raise ValueError("Evidence integrity MAC verification failed.")
    counter = pyaes.Counter(initial_value=int.from_bytes(iv, "big"))
    aes = pyaes.AESModeOfOperationCTR(enc_key, counter=counter)
    return aes.decrypt(ciphertext)


def encrypt_and_store(
    vault_root: Path,
    investigation_id: str,
    subdir: str,
    filename: str,
    plaintext: bytes,
) -> tuple[str, str]:
    """
    Encrypts evidence bytes at rest using AES-256-CTR + HMAC-SHA256
    and returns (relative_vault_path, sha256_of_original_bytes).
    """
    digest = sha256_bytes(plaintext)
    encrypted = _encrypt_bytes(plaintext)
    target_dir = vault_root / investigation_id / subdir
    target_dir.mkdir(parents=True, exist_ok=True)
    enc_name = f"{filename}.enc"
    out_path = target_dir / enc_name
    out_path.write_bytes(encrypted)
    rel_path = f"{investigation_id}/{subdir}/{enc_name}"
    return rel_path, digest


def read_decrypted(vault_root: Path, relative_path: str) -> bytes:
    target = (vault_root / relative_path).resolve()
    root_resolved = vault_root.resolve()
    if root_resolved not in target.parents or not target.exists():
        raise FileNotFoundError("Encrypted evidence file not found.")
    return _decrypt_bytes(target.read_bytes())
