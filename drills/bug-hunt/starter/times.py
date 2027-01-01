"""Periods of time."""

from dataclasses import dataclass


@dataclass(frozen=True, order=True)
class Period:
    """From `start` up to, but not including, `end`."""

    start: int
    end: int

    @property
    def minutes(self):
        return self.end - self.start

    def overlaps(self, other):
        """Whether the two share at least one minute."""
        return (
            self.start <= other.start <= self.end
            or self.start <= other.end <= self.end
        )
