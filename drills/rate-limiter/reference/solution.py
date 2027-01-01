from bisect import bisect_left
from collections import defaultdict


class Limiter:
    def __init__(self):
        self.default = (1, 1)
        self.special = {}
        self.is_sliding = False
        self.log = defaultdict(list)  # key -> times that went through
        self.next_sweep = 0
        self.longest = 0  # the longest window so far

    def rule(self, key):
        return self.special.get(key, self.default)

    def used(self, time, key):
        """Times of the requests that count against this key at `time`."""
        _, seconds = self.rule(key)
        start = time - seconds + 1 if self.is_sliding else time - time % seconds
        log = self.log.get(key, [])
        return log[bisect_left(log, start) :]

    def allow(self, time, key):
        self.sweep(time)
        if len(self.used(time, key)) >= self.rule(key)[0]:
            return False
        self.log[key].append(time)
        return True

    def wait(self, time, key):
        count, seconds = self.rule(key)
        used = self.used(time, key)
        if count == 0:
            return None
        if len(used) < count:
            return 0
        if self.is_sliding:
            return used[-count] + seconds - time
        return seconds - time % seconds

    def tracked(self, time):
        return sum(1 for key in self.log if self.used(time, key))

    def sweep(self, time):
        """Drop old data now and then, so the cost per request stays small."""
        if time < self.next_sweep:
            return
        longest = self.longest
        self.next_sweep = time + longest
        for key in list(self.log):
            # A key's limit may grow later, so keep what the longest window needs.
            kept = [t for t in self.log[key] if t > time - longest]
            if kept:
                self.log[key] = kept
            else:
                del self.log[key]


def simulate(commands):
    limiter = Limiter()
    results = []
    for name, *args in commands:
        if name == "limit":
            limiter.default = tuple(args)
            limiter.longest = max(limiter.longest, args[1])
            results.append(None)
        elif name == "limit_for":
            limiter.special[args[0]] = tuple(args[1:])
            limiter.longest = max(limiter.longest, args[2])
            results.append(None)
        elif name == "sliding":
            limiter.is_sliding = True
            results.append(None)
        else:
            results.append(getattr(limiter, name)(*args))
    return results
