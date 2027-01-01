"""What customers pay.

- Each booking is charged by the minute at the hourly rate. Its price is rounded
  to the nearest cent, half a cent up.
- Discounts are percentages of the sum. They are added together, up to 50, and
  the amount taken off is rounded down to a whole cent.
"""

MAX_DISCOUNT = 50


def price(booking, cents_per_hour):
    return (booking.period.minutes * cents_per_hour * 2 + 60) // 120


def invoice(bookings, cents_per_hour, discounts=()):
    total = sum(price(b, cents_per_hour) for b in bookings)
    percent = min(MAX_DISCOUNT, sum(discounts))
    return total - total * percent // 100
