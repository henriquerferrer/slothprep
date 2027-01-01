from heapq import heapify, heappop, heappush


class Cache:
    """Entries live in a dict in order of use. For LFU, a heap of (count, tick,
    key) is kept as well; entries that are out of date are skipped on the way out."""

    def __init__(self, capacity):
        self.capacity = capacity
        self.entries = {}  # key -> [value, size, count, tick]
        self.heap = []
        self.lfu = False
        self.tick = self.used = self.hits = self.misses = self.evictions = 0

    def policy(self, name):
        self.lfu = name == "lfu"
        self.rebuild()

    def rebuild(self):
        self.heap = [(e[2], e[3], k) for k, e in self.entries.items()] if self.lfu else []
        heapify(self.heap)

    def touch(self, key, entry):
        self.tick += 1
        entry[3] = self.tick
        self.entries.pop(key, None)
        self.entries[key] = entry
        if self.lfu:
            heappush(self.heap, (entry[2], entry[3], key))
            if len(self.heap) > 2 * len(self.entries) + 16:
                self.rebuild()

    def victim(self):
        if not self.lfu:
            return next(iter(self.entries))
        while True:
            _, tick, key = heappop(self.heap)
            if key in self.entries and self.entries[key][3] == tick:
                return key

    def get(self, key):
        entry = self.entries.get(key)
        if entry is None:
            self.misses += 1
            return None
        self.hits += 1
        entry[2] += 1
        self.touch(key, entry)
        return entry[0]

    def peek(self, key):
        entry = self.entries.get(key)
        return entry and entry[0]

    def put(self, key, value):
        evicted = self.put_sized(key, value, 1)
        return evicted[0] if evicted else None

    def put_sized(self, key, value, size):
        if size > self.capacity:
            return None
        old = self.entries.pop(key, None)
        if old:
            self.used -= old[1]
        evicted = []
        while self.used + size > self.capacity:
            loser = self.victim()
            self.used -= self.entries.pop(loser)[1]
            evicted.append(loser)
        self.evictions += len(evicted)
        self.used += size
        self.touch(key, [value, size, old[2] + 1 if old else 1, 0])
        return evicted

    def stats(self):
        return [self.hits, self.misses, self.evictions, self.used]


def simulate(commands):
    cache = Cache(commands[0][1])
    return [None] + [getattr(cache, name)(*args) for name, *args in commands[1:]]
