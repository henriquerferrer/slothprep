"""Commands of the room booking service.

Times are minutes since the start of the year. A day has 1440 of them.
"""

from bookings import Bookings
from pricing import invoice
from schedule import Schedule


def simulate(commands):
    bookings = Bookings()
    schedule = Schedule(bookings)
    actions = {
        # room, customer, start, end -> booking id, or None if the room is taken
        "book": bookings.book,
        # booking id -> True, or False if there is no such booking
        "cancel": bookings.cancel,
        # booking id, room, start, end -> True, or False if that is not possible
        "move": bookings.move,
        # room, day -> ["540-600 ana", ...]
        "day": schedule.day,
        # customer, cents per hour, [discount percentages] -> cents
        "invoice": lambda customer, rate, *discounts: invoice(
            bookings.of(customer), rate, *discounts
        ),
    }
    return [actions[name](*args) for name, *args in commands]
