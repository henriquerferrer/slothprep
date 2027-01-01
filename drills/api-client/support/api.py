"""A pretend HTTP API for orders, with a clock that only moves when you sleep."""

from dataclasses import dataclass, field


@dataclass
class Response:
    status: int
    body: object
    headers: dict = field(default_factory=dict)


PAGE = 3
_orders = []
_script = []
_log = []
_now = 0


def load(orders, script=None):
    """Start over. `script` lists what the next requests run into: a status
    number, [429, seconds] for a limit with Retry-After, or "ok"."""
    global _orders, _script, _log, _now
    _orders, _script, _log, _now = list(orders), list(script or []), [], 0


def get(path, params=None):
    """GET /orders answers {"items": [...], "next": cursor or None}.

    Pass the cursor back as the "cursor" parameter to get the next page.
    """
    params = dict(params or {})
    _log.append([_now, path, params.get("cursor")])
    trouble = _script.pop(0) if _script else "ok"
    if isinstance(trouble, list):
        return Response(trouble[0], {"error": "slow down"}, {"Retry-After": str(trouble[1])})
    if trouble != "ok":
        return Response(trouble, {"error": "trouble"})
    if path != "/orders":
        return Response(404, {"error": "not found"})
    cursor = params.get("cursor")
    start = 0 if cursor is None else int(cursor.removeprefix("c"))
    end = start + PAGE
    return Response(200, {"items": _orders[start:end], "next": f"c{end}" if end < len(_orders) else None})


def sleep(seconds):
    """Use this to wait, not time.sleep."""
    global _now
    _now += seconds


def log():
    """[time, path, cursor] for every request so far."""
    return list(_log)
