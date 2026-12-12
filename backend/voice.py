"""Gnani (Vachana) Voice AI service: Prisma v3.0 STT + Timbre v3.0 TTS.

The API key is read from the environment (.env -> GNANI_API_KEY); never hardcode it.
"""
import base64
import logging
import os
from typing import Optional, TypedDict

import requests
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger("bhashaops.voice")

STT_URL = "https://api.vachana.ai/stt/v3"
TTS_URL = "https://api.vachana.ai/api/v1/tts/inference"
STT_TIMEOUT_S = 45
TTS_TIMEOUT_S = 45


class VoiceServiceError(RuntimeError):
    """Raised when the Gnani STT call cannot produce a transcript."""


class TranscriptionResult(TypedDict):
    transcript: str
    detected_language: Optional[str]
    raw: dict


def _api_key() -> str:
    key = os.getenv("GNANI_API_KEY", "").strip()
    if not key:
        raise VoiceServiceError("GNANI_API_KEY is not set in .env")
    return key


def transcribe_audio(
    audio_bytes: bytes,
    filename: str = "speech.wav",
    content_type: str = "audio/wav",
) -> TranscriptionResult:
    """Send an audio clip to Gnani Prisma v3.0 and return a Romanized transcript."""
    if not audio_bytes:
        raise VoiceServiceError("Empty audio upload")

    files = {"audio_file": (filename, audio_bytes, content_type or "application/octet-stream")}
    data = {
        "model": "prisma-v3.0",
        "language_code": "indic-auto",
        # Romanized output so Odia/Hindi speech matches the Adaption JSON parser's training data
        "format": "transliterate",
    }
    try:
        resp = requests.post(
            STT_URL,
            headers={"X-API-Key-ID": _api_key()},
            files=files,
            data=data,
            timeout=STT_TIMEOUT_S,
        )
    except requests.RequestException as e:
        raise VoiceServiceError(f"Gnani STT request failed: {e}") from e

    if resp.status_code >= 400:
        raise VoiceServiceError(f"Gnani STT error {resp.status_code}: {resp.text[:300]}")

    try:
        payload = resp.json()
    except ValueError as e:
        raise VoiceServiceError(f"Gnani STT returned non-JSON response: {resp.text[:200]}") from e

    transcript = (
        payload.get("transcript")
        or payload.get("text")
        or (payload.get("data") or {}).get("transcript")
        or ""
    ).strip()
    detected = (
        payload.get("detected_language_code")
        or payload.get("detected_language")
        or payload.get("language_code")
    )
    if not transcript:
        raise VoiceServiceError("Gnani STT returned an empty transcript (no speech detected?)")

    return {"transcript": transcript, "detected_language": detected, "raw": payload}


def synthesize_speech(reply_text: str) -> Optional[str]:
    """Synthesize the reply with Gnani Timbre v3.0 and return base64 WAV.

    Never raises: on any failure (rate limit, network, bad key) returns None so the
    chat response still succeeds with text only.
    """
    if not reply_text or not reply_text.strip():
        return None
    try:
        body = {
            "text": reply_text,
            "voice": "Shivani",
            "model": "timbre-v3.0",
            "language": "hi-IN",
            "audio_config": {"sample_rate": 48000, "container": "wav"},
        }
        resp = requests.post(
            TTS_URL,
            headers={"X-API-Key-ID": _api_key(), "Content-Type": "application/json"},
            json=body,
            timeout=TTS_TIMEOUT_S,
        )
        if resp.status_code >= 400:
            logger.warning("Gnani TTS error %s: %s", resp.status_code, resp.text[:300])
            return None

        ctype = resp.headers.get("Content-Type", "").lower()
        if "json" in ctype:
            payload = resp.json()
            for key in ("audio_base64", "audio", "audio_content", "audioContent"):
                val = payload.get(key) or (payload.get("data") or {}).get(key)
                if isinstance(val, str) and val:
                    return val
            logger.warning("Gnani TTS JSON response had no audio field: %s", list(payload.keys()))
            return None

        if not resp.content:
            return None
        return base64.b64encode(resp.content).decode("ascii")
    except Exception as e:  # graceful degradation by design
        logger.warning("Gnani TTS failed: %s", e)
        return None
