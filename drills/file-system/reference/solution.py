import re
from dataclasses import dataclass, field


@dataclass
class File:
    text: str
    owner: str | None = None


@dataclass
class Folder:
    items: dict = field(default_factory=dict)


def parts(path):
    return [p for p in path.split("/") if p]


def copied(node):
    if isinstance(node, File):
        return File(node.text)
    return Folder({name: copied(child) for name, child in node.items.items()})


class FileSystem:
    def __init__(self):
        self.root = Folder()
        self.quota = {}

    def at(self, names):
        node = self.root
        for name in names:
            if not isinstance(node, Folder) or name not in node.items:
                return None
            node = node.items[name]
        return node

    def files(self, path):
        """(path, file) for every file at or under a path."""
        start = self.at(parts(path))

        def walk(node, names):
            if isinstance(node, File):
                yield "/" + "/".join(names), node
            elif node:
                for name, child in node.items.items():
                    yield from walk(child, [*names, name])

        return walk(start, parts(path))

    def mkdir(self, path):
        names = parts(path)
        if self.at(names) is not None:
            return False
        if any(isinstance(self.at(names[:i]), File) for i in range(len(names))):
            return False
        node = self.root
        for name in names:
            node = node.items.setdefault(name, Folder())
        return True

    def write(self, path, text, owner=None):
        *above, name = parts(path) or [""]
        folder = self.at(above)
        if not name or not isinstance(folder, Folder):
            return False
        if isinstance(folder.items.get(name), Folder):
            return False
        folder.items[name] = File(text, owner)
        return True

    def read(self, path):
        node = self.at(parts(path))
        return node.text if isinstance(node, File) else None

    def list(self, path):
        node = self.at(parts(path))
        if node is None:
            return None
        if isinstance(node, File):
            return [parts(path)[-1]]
        names = sorted(node.items)
        return [n + "/" if isinstance(node.items[n], Folder) else n for n in names]

    def remove(self, path):
        names = parts(path)
        if not names or self.at(names) is None:
            return False
        del self.at(names[:-1]).items[names[-1]]
        return True

    def place(self, source, target, keep):
        names, goal = parts(source), parts(target)
        node = self.at(names)
        if not names or node is None:
            return False
        if isinstance(self.at(goal), Folder):
            goal = [*goal, names[-1]]
        if goal == names:
            return False
        if isinstance(node, Folder) and goal[: len(names)] == names:
            return False
        folder = self.at(goal[:-1])
        if not isinstance(folder, Folder):
            return False
        old = folder.items.get(goal[-1])
        if old is not None and not (isinstance(old, File) and isinstance(node, File)):
            return False
        folder.items[goal[-1]] = copied(node) if keep else node
        if not keep:
            del self.at(names[:-1]).items[names[-1]]
        return True

    def move(self, source, target):
        return self.place(source, target, keep=False)

    def copy(self, source, target):
        return self.place(source, target, keep=True)

    def size(self, path):
        if self.at(parts(path)) is None:
            return None
        return sum(len(f.text) for _, f in self.files(path))

    def find(self, path, pattern):
        if not isinstance(self.at(parts(path)), Folder):
            return []
        rule = re.compile(".*".join(map(re.escape, pattern.split("*"))), re.DOTALL)
        return sorted(p for p, _ in self.files(path) if rule.fullmatch(parts(p)[-1]))

    def largest(self, path, n):
        if not isinstance(self.at(parts(path)), Folder):
            return []
        ranked = sorted((-len(f.text), p) for p, f in self.files(path))
        return [f"{p}({-size})" for size, p in ranked[:n]]

    def add_user(self, name, quota):
        if name in self.quota:
            return False
        self.quota[name] = quota
        return True

    def usage(self, name):
        if name not in self.quota:
            return None
        return sum(len(f.text) for _, f in self.files("/") if f.owner == name)

    def write_as(self, name, path, text):
        if name not in self.quota:
            return None
        old = self.at(parts(path))
        freed = 0
        if isinstance(old, File) and old.owner is not None:
            if old.owner != name:
                return None
            freed = len(old.text)
        left = self.quota[name] - self.usage(name) + freed - len(text)
        if left < 0 or not self.write(path, text, name):
            return None
        return left


def simulate(commands):
    fs = FileSystem()
    return [getattr(fs, name)(*args) for name, *args in commands]
