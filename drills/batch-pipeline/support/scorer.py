"""A slow service that scores a batch of texts. Safe to call from many threads."""

import threading
import time

MAX_BATCH = 8
DELAY = 0.04


class ScoreError(Exception):
    """The batch could not be scored this time."""


_lock = threading.Lock()
_bad = {}
_calls = 0
_active = 0
_most = 0


def reset(bad=None):
    """Start over. `bad` is {text: how many times a batch with it fails}."""
    global _calls, _active, _most
    with _lock:
        _bad.clear()
        _bad.update(bad or {})
        _calls = _active = _most = 0


def score(texts):
    """One whole number per text. Raises ScoreError for the whole batch."""
    global _calls, _active, _most
    if not 1 <= len(texts) <= MAX_BATCH:
        raise ValueError(f"a batch holds 1 to {MAX_BATCH} texts")
    with _lock:
        _calls += 1
        _active += 1
        _most = max(_most, _active)
    time.sleep(DELAY)
    with _lock:
        _active -= 1
        hit = [t for t in texts if _bad.get(t, 0) > 0]
        for t in hit:
            _bad[t] -= 1
        if hit:
            raise ScoreError("could not score this batch")
    return [sum(map(ord, t)) % 100 for t in texts]


def calls():
    return _calls


def most_at_once():
    return _most
