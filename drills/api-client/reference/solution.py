import re
from collections import Counter

import api

WAITS = [1, 2, 4]


class GaveUp(Exception):
    def __init__(self, status):
        super().__init__(status)
        self.status = status


def get(path, params):
    failures = 0
    while True:
        answer = api.get(path, params)
        if answer.status == 200:
            return answer.body
        if answer.status == 429:
            api.sleep(int(answer.headers["Retry-After"]))
        elif answer.status >= 500 and failures < len(WAITS):
            api.sleep(WAITS[failures])
            failures += 1
        else:
            raise GaveUp(answer.status)


def orders():
    cursor = None
    while True:
        page = get("/orders", {"cursor": cursor} if cursor else {})
        yield from page["items"]
        cursor = page["next"]
        if cursor is None:
            return


def ranked(rows):
    totals = Counter()
    for customer, cents in rows:
        totals[customer] += cents
    return sorted(([c, t] for c, t in totals.items()), key=lambda r: (-r[1], r[0]))


def amount(value):
    """Whole cents, or None."""
    if isinstance(value, str) and re.fullmatch(r"[0-9]+", value):
        return int(value)
    if type(value) is int and value >= 0:
        return value
    return None


def problem(order):
    if not isinstance(order, dict):
        return "not an order"
    if not isinstance(order.get("id"), str) or not order["id"]:
        return "no id"
    if not isinstance(order.get("customer"), str) or not order["customer"].strip():
        return "no customer"
    if amount(order.get("cents")) is None:
        return "bad amount"
    return None


def report():
    seen, rows, rejected, duplicates = set(), [], [], 0
    for position, order in enumerate(orders()):
        reason = problem(order)
        if reason:
            rejected.append([position, reason])
        elif order["id"] in seen:
            duplicates += 1
        else:
            seen.add(order["id"])
            rows.append([order["customer"].strip().lower(), amount(order["cents"])])
    return {"totals": ranked(rows), "duplicates": duplicates, "rejected": rejected}


ACTIONS = {
    "api": api.load,
    "api_trouble": api.load,
    "orders": lambda: [o["id"] for o in orders()],
    "totals": lambda: ranked((o["customer"], o["cents"]) for o in orders()),
    "report": report,
    "log": api.log,
}


def simulate(commands):
    results = []
    for name, *args in commands:
        try:
            results.append(ACTIONS[name](*args))
        except GaveUp as error:
            results.append(["error", error.status])
    return results
