def case(name, commands, **extra):
    return {"name": name, "commands": commands, **extra}


def rows(n, prefix="text"):
    return [{"id": i, "text": f"{prefix} {i}"} for i in range(n)]


messy = [
    {"id": 1, "text": "  two\n words "}, {"text": "no id"}, {"id": 2}, {"id": 3, "text": 7}, {"id": 4, "text": " \t "},
    {"id": 1, "text": "again"}, {"id": 4, "text": "now it is fine"}, {"id": 0, "text": "zero is an id"}, {"id": 5, "text": None},
]

LEVELS = [
    [
        case("clean and score", [["reset"], ["clean", messy[:3]], ["run", messy[:3]], ["calls"]], sample=True),
        case("messy records", [["clean", messy]]),
        case("full batches", [["reset"], ["run", rows(20)], ["calls"]]),
        case("shared texts are scored once", [["reset"], ["run", [{"id": i, "text": f"t{i % 3}"} for i in range(30)]], ["calls"]]),
        case("nothing to do", [["reset"], ["run", []], ["run", [{"id": 1, "text": " "}]], ["calls"]]),
    ],
    [
        case("forty batches, five at a time", [["reset"], ["run_pool", rows(320), 5], ["calls"], ["at_once", 5]], sample=True, seconds=1.2),
        case("more workers than batches", [["reset"], ["run_pool", rows(12), 9], ["calls"], ["at_once", 2]]),
        case("one worker", [["reset"], ["run_pool", rows(9), 1], ["calls"]]),
        case("nothing to do", [["reset"], ["run_pool", [], 4], ["calls"]]),
    ],
    [
        case("one bad text", [["reset_failing", {"text 2": 99}], ["run_safe", rows(8), 2], ["progress"]], sample=True),
        case("a second try is enough", [["reset_failing", {"text 2": 1}], ["run_safe", rows(8), 2], ["calls"], ["progress"]]),
        case("splitting in halves", [["reset_failing", {"text 5": 99}], ["run_safe", rows(8), 1], ["calls"]]),
        case("resume", [["reset_failing", {"text 1": 8, "text 9": 99}], ["run_safe", rows(12), 3], ["resume", 3], ["progress"], ["resume", 3], ["progress"]]),
        case("records that share a bad text", [["reset_failing", {"same": 99}], ["run_safe", [{"id": "a", "text": "same"}, {"id": "b", "text": "ok"}, {"id": "c", "text": " same "}], 2], ["progress"]]),
        case("nothing left to resume", [["reset_failing", {}], ["run_safe", rows(3), 2], ["resume", 2], ["progress"], ["calls"]]),
    ],
]
