def case(name, commands, **extra):
    return {"name": name, "commands": commands, **extra}


def book(room, who, start, end):
    return ["book", room, who, start, end]


busy = [book("Oak", f"c{i % 50}", i * 60, i * 60 + 45) for i in range(1500)]

LEVELS = [
    [
        case("one after the other", [book("Oak", "ana", 540, 600), book("Oak", "ben", 600, 660), book("Oak", "cal", 480, 540), ["day", "Oak", 0]], sample=True),
        case("around another booking", [book("Oak", "ana", 540, 600), book("Oak", "ben", 480, 1080), ["day", "Oak", 0]]),
        case("inside, and partly over", [book("Oak", "ana", 540, 660), book("Oak", "ben", 570, 580), book("Oak", "ben", 500, 541), book("Oak", "ben", 659, 700), book("Oak", "ben", 540, 660)]),
        case("another room is free", [book("Oak", "ana", 540, 600), book("Elm", "ben", 540, 600)]),
        case("over midnight", [book("Oak", "ana", 1380, 1500), ["day", "Oak", 0], ["day", "Oak", 1], ["day", "Oak", 2]]),
    ],
    [
        case("ninety minutes", [book("Oak", "ana", 540, 630), ["invoice", "ana", 2000]], sample=True),
        case("a discount stays with its invoice", [book("Oak", "ana", 540, 600), book("Oak", "ben", 600, 660), ["invoice", "ana", 1000, [10]], ["invoice", "ben", 1000], ["invoice", "ana", 1000, [10]], ["invoice", "ben", 1000, [5]]]),
        case("a discount given twice counts twice", [book("Oak", "ana", 0, 60), ["invoice", "ana", 1000, [10, 10]], ["invoice", "ana", 1000, [30, 30]], ["invoice", "ana", 1000, []]]),
        case("rounding each booking", [book("Oak", "ana", 0, 1), book("Oak", "ana", 1, 2), book("Oak", "ana", 2, 3), ["invoice", "ana", 30], ["invoice", "ana", 29], ["invoice", "ana", 100]]),
        case("rounding the discount", [book("Oak", "ana", 0, 60), ["invoice", "ana", 1999, [15]], ["invoice", "ana", 115, [20]], ["invoice", "ana", 290, [10]], ["invoice", "ana", 3, [33]]]),
        case("nothing booked", [["invoice", "ana", 1000], ["invoice", "ana", 1000, [10]]]),
    ],
    [
        case("cancelled", [book("Oak", "ana", 540, 600), ["day", "Oak", 0], ["cancel", 1], ["day", "Oak", 0], ["cancel", 1]], sample=True),
        case("each room its own", [book("Oak", "ana", 540, 600), ["day", "Oak", 0], ["day", "Birch", 0], book("Birch", "ben", 60, 90), ["day", "Birch", 0], ["day", "Oak", 0]]),
        case("a refused move changes nothing", [book("Oak", "ana", 540, 600), book("Oak", "ben", 600, 660), ["move", 1, "Oak", 630, 690], ["day", "Oak", 0], ["invoice", "ana", 1000], ["cancel", 1]]),
        case("moving over its own time", [book("Oak", "ana", 540, 600), ["day", "Oak", 0], ["move", 1, "Oak", 570, 630], ["day", "Oak", 0], ["move", 1, "Elm", 1500, 1560], ["day", "Oak", 0], ["day", "Elm", 1], ["move", 7, "Oak", 0, 10]]),
        case("asked for thousands of times", [*busy, ["day", "Oak", 3], *[["day", "Oak", 100 + i % 60] for i in range(40000)]], seconds=1.5),
    ],
]
