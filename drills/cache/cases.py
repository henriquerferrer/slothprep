def case(name, commands, **extra):
    return {"name": name, "commands": commands, **extra}


def puts(*keys):
    return [["put", k, k.upper()] for k in keys]


def gets(*keys):
    return [["get", k] for k in keys]


churn = [c for i in range(6000) for c in (["put", f"k{i}", "v"], ["get", f"k{i - 2000}"])]

LEVELS = [
    [
        case("evicts the one used longest ago", [["new", 2], *puts("a", "b"), *gets("a"), *puts("c"), *gets("b", "a", "c")], sample=True),
        case("replacing counts as use", [["new", 2], *puts("a", "b"), ["put", "a", "new"], *puts("c"), *gets("a", "b")]),
        case("a miss changes nothing", [["new", 2], *puts("a", "b"), *gets("z", "z"), *puts("c"), *gets("a")]),
        case("room for one", [["new", 1], *puts("a", "a", "b"), *gets("a", "b")]),
        case("a large cache", [["new", 4000], *churn], seconds=3),
    ],
    [
        case("several make room for one", [["new", 5], ["put_sized", "a", "A", 2], ["put_sized", "b", "B", 2], ["put", "c", "C"], ["put_sized", "d", "D", 4], ["stats"], ["peek", "c"]], sample=True),
        case("too large to fit", [["new", 3], *puts("a"), ["put_sized", "b", "B", 4], ["put_sized", "a", "A2", 4], ["get", "a"], ["stats"]]),
        case("growing an entry", [["new", 4], *puts("a", "b", "c"), ["put_sized", "a", "A2", 3], ["stats"], ["peek", "a"], ["put_sized", "a", "A3", 1], ["stats"]]),
        case("peek leaves no trace", [["new", 2], *puts("a", "b"), ["peek", "a"], ["peek", "z"], *puts("c"), ["peek", "a"], ["stats"]]),
    ],
    [
        case("evicts the one used least", [["new", 2], ["policy", "lfu"], *puts("a", "b"), *gets("a", "a", "b"), *puts("c"), *gets("b", "a", "c")], sample=True),
        case("ties go to the oldest use", [["new", 3], ["policy", "lfu"], *puts("a", "b", "c"), *gets("b", "a", "c"), *puts("d"), *puts("e"), *gets("a")]),
        case("counts restart after eviction", [["new", 2], ["policy", "lfu"], *puts("a"), *gets("a", "a"), *puts("b", "c"), *gets("c", "c", "c"), *puts("b"), *puts("a"), *puts("d")]),
        case("switching keeps counts", [["new", 2], *puts("a", "b"), *gets("a", "a", "b"), ["policy", "lfu"], *puts("c"), ["policy", "lru"], *gets("a"), *puts("d"), *gets("a", "d")]),
        case("replacing raises the count", [["new", 2], ["policy", "lfu"], *puts("a", "a", "b", "c"), *gets("a", "c")]),
        case("a large cache", [["new", 4000], ["policy", "lfu"], *churn], seconds=3),
    ],
]
