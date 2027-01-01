def case(name, commands, **extra):
    return {"name": name, "commands": commands, **extra}


many = [["set", f"k{i % 300}", str(i)] for i in range(3000)]
long_log = [["set_at", i, "k", str(i)] for i in range(1500)]

LEVELS = [
    [
        case("set, get, replace, delete", [["set", "a", "1"], ["get", "a"], ["set", "a", "2"], ["get", "a"], ["delete", "a"], ["get", "a"], ["delete", "a"]], sample=True),
        case("missing keys", [["get", "x"], ["delete", "x"], ["keys"]]),
        case("keys come back sorted", [["set", "b", "1"], ["set", "a", "1"], ["set", "B", "1"], ["set", "a", "2"], ["keys"], ["delete", "b"], ["keys"]]),
        case("an empty string is a value", [["set", "a", ""], ["get", "a"], ["keys"], ["delete", "a"]]),
        case("thousands of writes", many + [["get", "k7"], ["get", "k299"]]),
    ],
    [
        case("a value through time", [["set_at", 10, "a", "x"], ["set_at", 20, "a", "y"], ["get_at", 9, "a"], ["get_at", 10, "a"], ["get_at", 19, "a"], ["get_at", 20, "a"], ["get_at", 99, "a"]], sample=True),
        case("deleted in between", [["set_at", 1, "a", "x"], ["delete_at", 5, "a"], ["set_at", 8, "a", "z"], ["get_at", 4, "a"], ["get_at", 5, "a"], ["get_at", 7, "a"], ["get_at", 8, "a"], ["delete_at", 9, "q"], ["delete_at", 9, "a"], ["delete_at", 9, "a"]]),
        case("same time, last write wins", [["set_at", 5, "a", "1"], ["set_at", 5, "a", "2"], ["get_at", 5, "a"], ["delete_at", 5, "a"], ["get_at", 5, "a"]]),
        case("level 1 commands act now", [["set", "a", "old"], ["set_at", 10, "b", "1"], ["get", "a"], ["set", "a", "new"], ["get_at", 9, "a"], ["get_at", 10, "a"], ["delete", "b"], ["get_at", 10, "b"], ["get", "b"]]),
        case("reading the future does not move time", [["set_at", 3, "a", "1"], ["get_at", 100, "a"], ["set", "a", "2"], ["get_at", 3, "a"], ["get_at", 2, "a"]]),
        case("a long history", long_log + [["get_at", i * 2, "k"] for i in range(700)]),
    ],
    [
        case("expires at the end", [["set_ttl", 10, "a", "x", 5], ["get_at", 14, "a"], ["get_at", 15, "a"], ["keys_at", 14], ["keys_at", 15]], sample=True),
        case("a new write replaces the expiry", [["set_ttl", 1, "a", "x", 10], ["set_at", 5, "a", "y"], ["get_at", 50, "a"], ["set_ttl", 60, "a", "z", 1], ["get_at", 60, "a"], ["get_at", 61, "a"]]),
        case("the old value does not come back", [["set_at", 1, "a", "forever"], ["set_ttl", 5, "a", "brief", 2], ["get_at", 4, "a"], ["get_at", 6, "a"], ["get_at", 7, "a"]]),
        case("deleting an expired key", [["set_ttl", 1, "a", "x", 3], ["delete_at", 4, "a"], ["set_ttl", 5, "a", "x", 3], ["delete_at", 7, "a"], ["keys_at", 6], ["keys_at", 7]]),
        case("level 1 commands respect expiry", [["set_ttl", 1, "a", "x", 3], ["get", "a"], ["set_at", 4, "b", "y"], ["get", "a"], ["keys"], ["delete", "a"]]),
    ],
    [
        case("backup and restore", [["set_ttl", 1, "a", "x", 10], ["set_at", 2, "b", "y"], ["backup", 4], ["set_at", 5, "b", "changed"], ["restore", 20, 4], ["get_at", 20, "b"], ["get_at", 26, "a"], ["get_at", 27, "a"]], sample=True),
        case("the latest backup not after the time", [["set_at", 1, "a", "1"], ["backup", 2], ["set_at", 3, "a", "2"], ["backup", 4], ["set_at", 5, "a", "3"], ["backup", 6], ["restore", 10, 5], ["get", "a"], ["restore", 11, 2], ["get", "a"]]),
        case("nothing to restore", [["set_at", 5, "a", "1"], ["backup", 6], ["restore", 7, 5], ["get_at", 7, "a"]]),
        case("keys added since are gone", [["set_at", 1, "a", "1"], ["backup", 1], ["set_at", 2, "b", "2"], ["restore", 3, 1], ["keys_at", 3], ["keys_at", 2]]),
        case("the past survives a restore", [["set_at", 1, "a", "1"], ["backup", 1], ["set_at", 2, "a", "2"], ["restore", 3, 1], ["get_at", 2, "a"], ["get_at", 3, "a"]]),
        case("expired keys are not saved", [["set_ttl", 1, "a", "x", 2], ["set_at", 1, "b", "y"], ["backup", 3], ["restore", 9, 3], ["keys_at", 9]]),
        case("a backup does not move time", [["set_at", 1, "a", "1"], ["backup", 9], ["set", "a", "2"], ["get_at", 1, "a"], ["get_at", 0, "a"]]),
        case("one backup restored twice", [["set_ttl", 0, "a", "x", 7], ["backup", 2], ["restore", 10, 2], ["get_at", 14, "a"], ["get_at", 15, "a"], ["restore", 20, 2], ["get_at", 24, "a"], ["get_at", 25, "a"]]),
    ],
]
