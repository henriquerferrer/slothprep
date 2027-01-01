def case(name, commands, **extra):
    return {"name": name, "commands": commands, **extra}


def order(i, customer="ana", cents=100):
    return {"id": f"o{i}", "customer": customer, "cents": cents}


seven = [order(i, ["ana", "ben", "cal"][i % 3], 100 * (i + 1)) for i in range(7)]
wrong = [
    order(1, " Ana ", 100), "junk", None, {"customer": "ana", "cents": 1}, order("", "", 5) | {"id": ""}, order(2, "  ", 5), order(3, "ben", 12.5),
    order(4, "ben", True), order(5, "ben", "1250"), order(6, "ben", "12.50"), order(7, "ben", -1), order(1, "ANA", 999), order(8, "ana", 0), order(9, None, None),
    order(10, "ben", None), order(6, "ben", 6), [1], order(11, "ÉVA", "٣"),
]

LEVELS = [
    [
        case("three pages", [["api", seven], ["orders"], ["totals"], ["log"]], sample=True),
        case("no orders", [["api", []], ["orders"], ["totals"], ["log"]]),
        case("exactly two pages", [["api", seven[:6]], ["orders"], ["log"]]),
        case("ties by name", [["api", [order(1, "cal"), order(2, "ana"), order(3, "ben", 50), order(4, "ben", 50)]], ["totals"]]),
    ],
    [
        case("a server error, then a limit", [["api_trouble", seven, ["ok", 500, [429, 30]]], ["orders"], ["log"]], sample=True),
        case("gives up after four", [["api_trouble", seven, ["ok", 500, 502, 503, 504]], ["orders"], ["log"]]),
        case("three failures are survived, on every page", [["api_trouble", seven, [500, 500, 500, "ok", 500, 500, 500]], ["totals"], ["log"]]),
        case("limits do not count as failures", [["api_trouble", seven[:2], [500, [429, 5], 500, [429, 5], 500, [429, 0]]], ["orders"], ["log"]]),
        case("limits do not reset the count", [["api_trouble", seven[:2], [500, 500, 500, [429, 7], 503]], ["orders"], ["log"]]),
        case("no second try for other errors", [["api_trouble", seven, ["ok", 401]], ["orders"], ["log"], ["orders"]]),
    ],
    [
        case("a little of everything", [["api", wrong[:12]], ["report"]], sample=True),
        case("all kinds of wrong", [["api", wrong], ["report"]]),
        case("a rejected order does not use up its id", [["api", [order(1, "ana", "x"), order(1, "ana", 5), order(1, "ben", 7)]], ["report"]]),
        case("trouble while reporting", [["api_trouble", wrong, ["ok", [429, 9], 500, "ok", 404]], ["report"], ["log"], ["report"]]),
        case("nothing wrong", [["api", seven], ["report"]]),
    ],
]
