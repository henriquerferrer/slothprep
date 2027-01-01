def case(name, commands, **extra):
    return {"name": name, "commands": commands, **extra}


ALL = "0.0.0.0/0"

LEVELS = [
    [
        case("a small block", [["first", "10.0.0.0/30", 2], ["last", "10.0.0.0/30", 2], ["size", "10.0.0.0/30"]], sample=True),
        case("crossing a dot", [["first", "10.0.0.0/23", 1], ["last", "10.0.1.3/23", 2], ["first", "10.0.255.254/31", 9]]),
        case("any address names its block", [["first", "10.0.0.7/30", 9], ["last", "192.168.77.1/16", 1]]),
        case("the whole internet", [["size", ALL], ["first", ALL, 2], ["last", "9.9.9.9/0", 2]]),
        case("a block of one", [["first", "1.2.3.4", 5], ["last", "1.2.3.4/32", 5], ["size", "1.2.3.4"]]),
    ],
    [
        case("slices", [["slice", "10.0.0.0/29", 1, 7, 2], ["slice", "10.0.0.0/29", None, None, -3], ["index", "10.0.0.0/29", "10.0.0.5"]], sample=True),
        case("negative positions", [["slice", "10.0.0.0/29", -2, None, None], ["slice", "10.0.0.0/29", None, -6, None], ["slice", "10.0.0.0/29", -1, -4, -1], ["slice", "10.0.0.0/29", 5, 2, None], ["slice", "10.0.0.0/29", 6, 99, 1], ["slice", "10.0.0.0/29", -99, 2, 1]]),
        case("far into a large block", [["slice", ALL, 4000000000, 4000000002, 1], ["slice", ALL, None, None, 2000000000], ["slice", "10.0.0.0/8", -1, None, None]]),
        case("positions", [["index", "10.0.0.0/8", "10.1.0.0"], ["index", "10.0.0.0/8", "11.0.0.0"], ["index", "10.0.0.0/8", "9.255.255.255"], ["index", ALL, "255.255.255.255"]]),
    ],
    [
        case("around an exclusion", [["walk", ["10.0.0.0/29"], ["10.0.0.2/31"], 1, 3], ["count", ["10.0.0.0/29"], ["10.0.0.2/31"]], ["cover", "10.0.0.1", "10.0.0.6"]], sample=True),
        case("overlapping blocks count once", [["count", ["10.0.0.0/24", "10.0.0.128/25", "10.0.1.0/24"], []], ["walk", ["10.0.1.0/30", "10.0.0.0/30", "10.0.0.2/31"], [], 2, 4]]),
        case("overlapping exclusions", [["walk", ["10.0.0.0/28"], ["10.0.0.0/30", "10.0.0.2", "10.0.0.8/29"], 0, 9], ["count", ["10.0.0.0/30"], ["10.0.0.0/8"]], ["walk", ["10.0.0.0/30"], ["10.0.0.0/8"], 0, 3]]),
        case("a long way in", [["walk", [ALL], ["10.0.0.0/8"], 4000000000, 2], ["count", [ALL], ["10.0.0.0/8", "127.0.0.0/8"]], ["walk", ["10.0.0.0/30"], [], 4, 1]]),
        case("covers", [["cover", "0.0.0.0", "255.255.255.255"], ["cover", "1.2.3.4", "1.2.3.4"], ["cover", "10.0.0.0", "10.0.1.0"], ["cover", "0.0.0.1", "0.0.0.255"]]),
    ],
]
