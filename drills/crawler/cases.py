def case(name, commands, **extra):
    return {"name": name, "commands": commands, **extra}


def tree(host, size, fan=6):
    """Pages 0 to size-1. Each links to its children, back to 0 and to itself."""
    def url(i):
        return f"http://{host}/{i}"

    return {
        url(i): [url(c) for c in range(i * fan + 1, min(size, i * fan + fan + 1))] + [url(0), url(i)]
        for i in range(size)
    }


A = "http://a.test"
small = {f"{A}/": [f"{A}/1", f"{A}/2", "http://b.test/"], f"{A}/1": [f"{A}/"], f"{A}/2": [f"{A}/3"], "http://b.test/": [f"{A}/4"]}
dense = {f"{A}/{i}": [f"{A}/{j}" for j in range(60)] for i in range(60)}
two = {**tree("a.test", 30), **tree("b.test", 30)}
two[f"{A}/0"] = [*two[f"{A}/0"], "http://b.test/0", "http://c.test/"]

LEVELS = [
    [
        case("stays on the host", [["web", small], ["crawl", f"{A}/"], ["report"]], sample=True),
        case("links that go round", [["web", {f"{A}/": [f"{A}/", f"{A}/b"], f"{A}/b": [f"{A}/"]}], ["crawl", f"{A}/"], ["report"]]),
        case("the part after #", [["web", {f"{A}/": [f"{A}/b#one", f"{A}/b#two", f"{A}/#top"], f"{A}/b": []}], ["crawl", f"{A}/#start"], ["report"]]),
        case("hosts that look alike", [["web", {f"{A}/": ["http://b.a.test/", "http://a.test.evil/", "https://a.test/s"]}], ["crawl", f"{A}/"]]),
        case("a page that is not there", [["web", {}], ["crawl", f"{A}/"]]),
    ],
    [
        case("sixty pages, eight at a time", [["web", tree("a.test", 60)], ["crawl_fast", f"{A}/0", 8], ["report"], ["at_once", 8]], sample=True, seconds=1.4),
        case("every page links to every page", [["web", dense], ["crawl_fast", f"{A}/0", 10], ["report"], ["at_once", 10]], seconds=1.4),
        case("one worker is allowed", [["web", tree("a.test", 5)], ["crawl_fast", f"{A}/0", 1], ["report"]]),
        case("a long chain ends", [["web", {f"{A}/{i}": [f"{A}/{i + 1}"] for i in range(10)}], ["crawl_fast", f"{A}/0", 4], ["report"]]),
    ],
    [
        case("two hosts, four at a time each", [["web_failing", two, {}], ["crawl_hosts", [f"{A}/0", "http://b.test/0"], 8, 4], ["report"], ["host_at_once", "a.test", 4], ["host_at_once", "b.test", 4], ["at_once", 8]], sample=True, seconds=1.5),
        case("fails twice, then works", [["web_failing", small, {f"{A}/2": 2}], ["crawl_hosts", [f"{A}/"], 4, 4], ["report"]]),
        case("fails for good", [["web_failing", small, {f"{A}/2": 9, f"{A}/1": 3}], ["crawl_hosts", [f"{A}/"], 4, 4], ["report"]]),
        case("the same start twice", [["web_failing", small, {}], ["crawl_hosts", [f"{A}/", f"{A}/#x"], 4, 1], ["report"], ["host_at_once", "a.test", 1]]),
        case("a busy host does not block a quiet one", [["web_failing", {**{f"{A}/": [f"{A}/{i}" for i in range(120)]}, **{f"http://b.test/{i}": [f"http://b.test/{i + 1}"] for i in range(60)}}, {}], ["crawl_hosts", [f"{A}/", "http://b.test/0"], 3, 2], ["report"]], seconds=3.4),
    ],
]
