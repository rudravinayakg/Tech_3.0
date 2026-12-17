"""Backward-compatible re-export of rule specifications."""

from app.detection.rules import THREAT_CATEGORIES, CategorySpec

__all__ = ["CategorySpec", "THREAT_CATEGORIES"]
