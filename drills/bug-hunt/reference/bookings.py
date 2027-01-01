"""Who has which room, and when."""

from dataclasses import dataclass

from times import Period


@dataclass(frozen=True)
class Booking:
    id: int
    room: str
    customer: str
    period: Period


class Bookings:
    def __init__(self):
        self._by_id = {}
        self._last_id = 0
        self.version = 0  # goes up with every change

    def all(self):
        return list(self._by_id.values())

    def of(self, customer):
        return [b for b in self.all() if b.customer == customer]

    def _free(self, room, period, ignore=None):
        return not any(
            b.room == room and b.id != ignore and b.period.overlaps(period)
            for b in self._by_id.values()
        )

    def _put(self, booking):
        self._by_id[booking.id] = booking
        self.version += 1

    def book(self, room, customer, start, end):
        """The id of the new booking, or None if the room is taken."""
        period = Period(start, end)
        if not self._free(room, period):
            return None
        self._last_id += 1
        self._put(Booking(self._last_id, room, customer, period))
        return self._last_id

    def cancel(self, booking_id):
        """Whether there was such a booking."""
        if booking_id not in self._by_id:
            return False
        del self._by_id[booking_id]
        self.version += 1
        return True

    def move(self, booking_id, room, start, end):
        """Move a booking, which may overlap its own old time.

        False, changing nothing, if it does not exist or the room is taken.
        """
        booking = self._by_id.get(booking_id)
        period = Period(start, end)
        if booking is None or not self._free(room, period, ignore=booking_id):
            return False
        self._put(Booking(booking_id, room, booking.customer, period))
        return True
