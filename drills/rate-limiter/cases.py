def case(name, commands, **extra):
    return {"name": name, "commands": commands, **extra}


def ask(*times, key="a"):
    return [["allow", t, key] for t in times]


LEVELS = [
    [
        case("two per ten seconds", [["limit", 2, 10], *ask(1, 2, 3, 9, 10, 11, 12)], sample=True),
        case("keys do not share", [["limit", 1, 5], *ask(0), *ask(0, key="b"), *ask(4), *ask(4, key="b"), *ask(5)]),
        case("windows start at zero, not at the first request", [["limit", 1, 10], *ask(9, 10, 19, 20)]),
        case("refused requests do not count", [["limit", 1, 10], *ask(0, 1, 2, 3, 10, 11)]),
    ],
    [
        case("no double burst", [["limit", 2, 10], ["sliding"], *ask(8, 9, 10, 17, 18, 19, 20)], sample=True),
        case("how long to wait", [["limit", 2, 10], ["sliding"], ["wait", 0, "a"], *ask(1, 4), ["wait", 5, "a"], ["wait", 11, "a"], *ask(11), ["wait", 11, "a"]]),
        case("waiting for a fixed window", [["limit", 1, 10], ["wait", 3, "a"], *ask(3), ["wait", 3, "a"], ["wait", 9, "a"], ["wait", 10, "a"]]),
        case("many requests at one moment", [["limit", 3, 5], ["sliding"], *ask(2, 2, 2, 2, 6, 7, 7, 7, 7)]),
        case("fixed still works", [["limit", 2, 10], *ask(8, 9, 10, 11, 12)]),
    ],
    [
        case("a key with its own limit", [["limit", 1, 10], ["sliding"], ["limit_for", "vip", 3, 10], *ask(1, 2, 3, 4, key="vip"), *ask(1 + 4, 6)], sample=True),
        case("changed while in use", [["limit", 2, 10], ["sliding"], *ask(1, 2), ["limit_for", "a", 3, 10], *ask(3, 4), ["limit_for", "a", 1, 10], *ask(12, 13), ["wait", 13, "a"]]),
        case("blocked", [["limit", 2, 10], ["limit_for", "a", 0, 10], *ask(1), ["wait", 1, "a"], *ask(1, key="b")]),
        case("keys that still matter", [["limit", 2, 10], ["sliding"], *ask(1), *ask(5, key="b"), ["tracked", 5], ["tracked", 10], ["tracked", 11], ["tracked", 15]]),
        case("a window that was wide before", [["limit", 5, 5], ["sliding"], ["limit_for", "a", 1, 100], *ask(0, key="x"), *ask(99), ["limit_for", "a", 1, 5], *ask(105, key="b"), ["limit_for", "a", 1, 100], *ask(106)]),
        case("a wider window counts earlier requests", [["limit", 1, 5], ["sliding"], *ask(1, 4), ["limit_for", "a", 1, 20], ["wait", 4, "a"], ["tracked", 20], ["tracked", 21]]),
    ],
]
