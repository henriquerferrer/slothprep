from bisect import bisect_right


class Store:
    def __init__(self):
        self.history = {}  # key -> [(time, value, expires)], value None when deleted
        self.now = 0
        self.backups = []  # (time, {key: (value, ttl left)})

    def write(self, time, key, value, ttl=None):
        self.now = max(self.now, time)
        expires = None if ttl is None else time + ttl
        self.history.setdefault(key, []).append((time, value, expires))

    def get(self, time, key):
        entry = self.entry(time, key)
        return entry and entry[1]

    def entry(self, time, key):
        log = self.history.get(key, [])
        i = bisect_right(log, time, key=lambda e: e[0]) - 1
        if i < 0:
            return None
        _, value, expires = log[i]
        if value is None or (expires is not None and time >= expires):
            return None
        return log[i]

    def delete(self, time, key):
        self.now = max(self.now, time)
        if self.entry(time, key) is None:
            return False
        self.write(time, key, None)
        return True

    def keys(self, time):
        return sorted(k for k in self.history if self.entry(time, k))

    def backup(self, time):
        self.now = max(self.now, time)
        saved = {}
        for key in self.keys(time):
            _, value, expires = self.entry(time, key)
            saved[key] = (value, None if expires is None else expires - time)
        self.backups.append((time, saved))
        return len(saved)

    def restore(self, time, backup_time):
        self.now = max(self.now, time)
        found = [b for b in self.backups if b[0] <= backup_time]
        if not found:
            return False
        for key in self.keys(time):
            self.write(time, key, None)
        for key, (value, ttl) in found[-1][1].items():
            self.write(time, key, value, ttl)
        return True


def simulate(commands):
    s = Store()
    actions = {
        "set": lambda k, v: s.write(s.now, k, v),
        "get": lambda k: s.get(s.now, k),
        "delete": lambda k: s.delete(s.now, k),
        "keys": lambda: s.keys(s.now),
        "set_at": s.write,
        "delete_at": s.delete,
        "get_at": s.get,
        "set_ttl": s.write,
        "keys_at": s.keys,
        "backup": s.backup,
        "restore": s.restore,
    }
    return [actions[name](*args) for name, *args in commands]
