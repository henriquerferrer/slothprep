def case(name, commands, **extra):
    return {"name": name, "commands": commands, **extra}


TREE = [["mkdir", "/a/b"], ["write", "/a/x.txt", "one"], ["write", "/a/b/y.txt", "three"]]

LEVELS = [
    [
        case("make, write, read, list", [["mkdir", "/docs/old"], ["write", "/docs/a.txt", "hi"], ["read", "/docs/a.txt"], ["list", "/docs"], ["list", "/"]], sample=True),
        case("things that are not there", [["read", "/x"], ["list", "/x"], ["write", "/no/a.txt", "t"], ["list", "/"]]),
        case("files and folders do not mix", [["write", "/f", "t"], ["mkdir", "/f"], ["mkdir", "/f/g"], ["write", "/f/g", "t"], ["mkdir", "/d"], ["write", "/d", "t"], ["read", "/d"], ["list", "/f"], ["mkdir", "/"], ["write", "/", "t"]]),
        case("replacing and empty text", [["write", "/f", "one"], ["write", "/f", ""], ["read", "/f"], ["mkdir", "/d"], ["mkdir", "/d"], ["list", "/d"]]),
    ],
    [
        case("move a folder", TREE + [["move", "/a/b", "/c"], ["list", "/"], ["read", "/c/y.txt"], ["list", "/a"]], sample=True),
        case("into an existing folder", TREE + [["mkdir", "/c"], ["move", "/a/x.txt", "/c"], ["copy", "/a/b", "/c"], ["list", "/c"], ["list", "/a"], ["read", "/c/b/y.txt"]]),
        case("a copy is separate", TREE + [["copy", "/a", "/z"], ["write", "/z/b/y.txt", "new"], ["read", "/a/b/y.txt"], ["remove", "/a"], ["read", "/z/b/y.txt"], ["read", "/a/x.txt"]]),
        case("moves that are refused", TREE + [["move", "/", "/q"], ["move", "/a", "/a/b"], ["move", "/a", "/a"], ["move", "/a/x.txt", "/a/x.txt"], ["move", "/q", "/r"], ["move", "/a/x.txt", "/q/r"], ["move", "/a/b", "/a/x.txt"], ["list", "/a"]]),
        case("files replace files, not folders", TREE + [["write", "/x.txt", "top"], ["copy", "/x.txt", "/a"], ["read", "/a/x.txt"], ["mkdir", "/a/b/x.txt"], ["copy", "/x.txt", "/a/b"], ["list", "/a/b"], ["mkdir", "/b"], ["move", "/b", "/a"], ["list", "/"]]),
        case("remove", TREE + [["remove", "/a/b"], ["list", "/a"], ["remove", "/a/b"], ["remove", "/"], ["remove", "/a/x.txt"], ["list", "/a"]]),
        case("similar names are not inside", [["mkdir", "/a"], ["mkdir", "/ab"], ["move", "/a", "/ab"], ["list", "/ab"], ["list", "/"]]),
    ],
    [
        case("size and find", TREE + [["size", "/a"], ["size", "/a/x.txt"], ["find", "/", "*.txt"], ["largest", "/", 1]], sample=True),
        case("patterns", [["write", f"/{n}", "t"] for n in ("a.py", "aXpy", "b.py", "ab.pyc", "[a].py")] + [["find", "/", p] for p in ("a.py", "*.py", "a*", "*", "*b*", "[a]*", "")]),
        case("ties in path order", [["mkdir", "/d"], ["write", "/d/b", "22"], ["write", "/d/a", "22"], ["write", "/c", "333"], ["write", "/e", ""], ["largest", "/", 9], ["largest", "/d", 1], ["largest", "/c", 1], ["largest", "/q", 1]]),
        case("nothing there", [["size", "/q"], ["size", "/"], ["find", "/q", "*"], ["write", "/f", "t"], ["find", "/f", "*"]]),
    ],
    [
        case("a quota", [["add_user", "ana", 10], ["write_as", "ana", "/a", "1234"], ["write_as", "ana", "/b", "1234567"], ["read", "/b"], ["write_as", "ana", "/a", "1234567"], ["usage", "ana"]], sample=True),
        case("refused writes", [["add_user", "ana", 10], ["add_user", "ana", 99], ["write_as", "ben", "/a", "1"], ["mkdir", "/d"], ["write_as", "ana", "/d", "1"], ["write_as", "ana", "/q/a", "1"], ["usage", "ana"], ["usage", "ben"]]),
        case("another user's file", [["add_user", "ana", 10], ["add_user", "ben", 10], ["write_as", "ana", "/a", "123"], ["write_as", "ben", "/a", "1"], ["read", "/a"], ["write", "/a", "free"], ["usage", "ana"], ["write_as", "ben", "/a", "1"], ["usage", "ben"]]),
        case("moved, copied, removed", [["add_user", "ana", 10], ["write_as", "ana", "/a", "1234"], ["move", "/a", "/b"], ["usage", "ana"], ["copy", "/b", "/c"], ["usage", "ana"], ["remove", "/b"], ["usage", "ana"], ["write_as", "ana", "/c", "1234567890"]]),
        case("replaced by a move", [["add_user", "ana", 10], ["write_as", "ana", "/a", "1234"], ["write", "/b", "x"], ["move", "/b", "/a"], ["usage", "ana"], ["read", "/a"]]),
    ],
]
