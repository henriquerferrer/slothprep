def case(name, commands, **extra):
    return {"name": name, "commands": commands, **extra}


def there_and_back(**values):
    return (
        [["set", k, v] for k, v in values.items()]
        + [["save"], ["wipe"], ["load"]]
        + [["get", k] for k in values]
    )


awkward = {"quote": "\"'`", "lines": "a\nb\r\n\n", "marks": "a,b;c:d|e=f", "slashes": "\\n\\\\", "empty": "", "digits": "12:ab", "accents": "ação 🦥", "null": "\u0000"}
deep = []
for _ in range(60):
    deep = [deep]

LEVELS = [
    [
        case("save, forget, load", [["set", "a", "1"], ["set", "b", "two words"], ["save"], ["wipe"], ["get", "a"], ["load"], ["get", "a"], ["get", "b"]], sample=True),
        case("awkward characters", there_and_back(**awkward)),
        case("awkward keys", [["set", k, "x"] for k in awkward.values()] + [["save"], ["wipe"], ["load"]] + [["get", k] for k in awkward.values()]),
        case("loading replaces memory", [["set", "a", "1"], ["save"], ["set", "a", "2"], ["set", "b", "3"], ["load"], ["get", "a"], ["get", "b"]]),
        case("nothing on the disk", [["set", "a", "1"], ["load"], ["get", "a"]]),
        case("an empty store", [["save"], ["set", "a", "1"], ["load"], ["get", "a"]]),
    ],
    [
        case("types survive", there_and_back(a=1, b=1.5, c=True, d="1", e=[1, "x", [None]], f={"k": {"n": -3}}), sample=True, exact=True),
        case("look-alikes stay apart", there_and_back(a=[1, 1.0, True, "True", "1"], b=[None, "None", ""], c=[0, 0.0, False, "0"], d=[-0.5, 1e300, 1e-9, 0.1]), exact=True),
        case("empty containers", there_and_back(a=[], b={}, c=[[], {}], d={"": []}), exact=True),
        case("awkward text inside containers", there_and_back(a=[awkward], b={k: [k] for k in awkward.values()}), exact=True),
        case("deep nesting", there_and_back(a=deep), exact=True),
        case("large numbers", there_and_back(a=2**70, b=-(2**70)), exact=True),
    ],
    [
        case("one changed character", [["set", "a", "hello"], ["save"], ["damage", -1], ["wipe"], ["set", "b", "kept"], ["load"], ["get", "b"], ["get", "a"]], sample=True),
        case("changed anywhere", [c for p in (0, 1, 3, 5, 8, 12, -2) for c in (["set", "a", "hello"], ["save"], ["damage", p], ["load"], ["get", "a"])]),
        case("cut short", [["set", "a", "hello"], ["save"], ["cut", 5], ["load"], ["save"], ["cut", 0], ["load"], ["get", "a"]]),
        case("fine again after saving", [["set", "a", [1]], ["save"], ["damage", 2], ["load"], ["save"], ["load"], ["get", "a"]]),
    ],
]
