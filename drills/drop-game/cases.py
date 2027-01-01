def case(name, commands, **extra):
    return {"name": name, "commands": commands, **extra}


def drops(text):
    return [["drop", int(c)] for c in text]


LEVELS = [
    [
        case("three in a row", [["new", 4, 3, 3, "XO"], *drops("001122"), ["board"], ["drop", 9]], sample=True),
        case("upwards, and both diagonals", [["new", 5, 4, 3, "XO"], *drops("01010"), ["new", 5, 4, 3, "XO"], *drops("0112322"), ["board"], ["new", 5, 4, 3, "XO"], *drops("4332122"), ["board"]]),
        case("the piece in the middle completes it", [["new", 5, 2, 3, "XO"], *drops("00221"), ["board"]]),
        case("draw, and a win on the last place", [["new", 2, 2, 3, "XO"], *drops("0011"), ["drop", 0], ["new", 2, 1, 2, "X"], *drops("01")]),
        case("refused moves keep the turn", [["new", 2, 2, 2, "XO"], *drops("00"), ["drop", 0], ["drop", -1], ["drop", 2], ["drop", 1]]),
        case("three players", [["new", 4, 4, 3, "ABC"], *drops("012012"), ["drop", 0], ["board"]]),
        case("one is enough", [["new", 2, 2, 1, "XO"], ["drop", 1], ["drop", 9]]),
    ],
    [
        case("back and forth", [["new", 4, 3, 3, "XO"], *drops("011"), ["undo", 2], ["board"], ["turn"], ["redo", 1], ["board"]], sample=True),
        case("more than there is", [["new", 4, 3, 3, "XO"], ["undo", 3], ["redo", 1], *drops("01"), ["undo", 9], ["turn"], ["redo", 9], ["turn"]]),
        case("undoing a win", [["new", 4, 3, 2, "XO"], *drops("010"), ["turn"], ["undo", 1], ["turn"], ["drop", 2], ["redo", 1], ["board"]]),
        case("redoing a win", [["new", 4, 3, 2, "XO"], *drops("010"), ["undo", 2], ["redo", 2], ["turn"], ["drop", 1]]),
        case("a refused drop keeps the redo", [["new", 2, 1, 2, "XO"], *drops("01"), ["undo", 1], ["drop", 0], ["redo", 1], ["turn"]]),
    ],
    [
        case("save and load", [["new", 7, 6, 4, "XO"], *drops("334"), ["save"], ["load", "4,3,3,XO:0,1,0"], ["board"], ["undo", 1], ["save"]], sample=True),
        case("texts that are broken", [["new", 2, 2, 2, "XO"], ["drop", 0]] + [["load", t] for t in ("", "2,2,2,XO", "2,2,2,XX:", "0,2,2,XO:", "2,2,2,:", "2,2,2,XO:0,", "2,2,2,XO:,0", "2,2,2,XO:5", "2,2,2,XO:0,0,0", "2,2,2,XO:0,1,0,1", "2,2,2,XO:-1", "2,2,2,XO: 0", "2,2,2,XO:0\n", "2,2,2,xo:0", "2,2,2,XO:²", "2,2,2,XO:0:1")] + [["save"]]),
        case("a game without moves", [["new", 9, 9, 9, "X"], ["load", "2,2,2,XO:"], ["save"], ["turn"]]),
        case("looking back", [["new", 3, 2, 3, "XO"], *drops("012"), ["board_at", 0], ["board_at", 2], ["board_at", 4], ["undo", 1], ["board_at", 3], ["redo", 1], ["save"]]),
        case("scores", [["scores", ["3,3,2,XO:0,1,0", "3,3,2,XO:0,2,0", "3,3,2,XO:0,1,2,1", "3,3,2,XO:0", "nope", "2,1,2,XO:0,1"]], ["scores", []]]),
    ],
]
