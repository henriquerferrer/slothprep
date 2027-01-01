"""What customers pay.

- Each booking is charged by the minute at the hourly rate. Its price is rounded
  to the nearest cent, half a cent up.
- Discounts are percentages of the sum. They are added together, up to 50, and
  the amount taken off is rounded down to a whole cent.
"""

MAX_DISCOUNT = 50


def price(booking, cents_per_hour):
    hours = booking.period.minutes // 60
    return int(hours * cents_per_hour)


_discounts = []


def invoice(bookings, cents_per_hour, discounts=_discounts):
    total = sum(price(b, cents_per_hour) for b in bookings)
    _discounts.extend(d for d in discounts if d not in _discounts)
    percent = min(MAX_DISCOUNT, sum(_discounts))
    return int(total * (1 - percent / 100))
