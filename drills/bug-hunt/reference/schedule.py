"""The screen in the hall."""

from times import Period

DAY = 1440


class Schedule:
    def __init__(self, bookings):
        self._bookings = bookings
        self._cache = {}
        self._version = None

    def day(self, room, day):
        """The bookings in a room that touch a day, in order of time.

        Times are minutes since the start of that day, cut off at its edges.
        """
        if self._version != self._bookings.version:
            self._cache.clear()
            self._version = self._bookings.version
        key = (room, day)
        if key not in self._cache:
            self._cache[key] = self._build(room, day)
        return self._cache[key]

    def _build(self, room, day):
        whole = Period(day * DAY, (day + 1) * DAY)
        found = sorted(
            (b.period, b.customer)
            for b in self._bookings.all()
            if b.room == room and b.period.overlaps(whole)
        )
        return [
            f"{max(p.start, whole.start) - whole.start}-{min(p.end, whole.end) - whole.start} {who}"
            for p, who in found
        ]
