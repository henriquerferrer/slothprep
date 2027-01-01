def number(address):
    value = 0
    for part in address.split("."):
        value = value * 256 + int(part)
    return value


def text(value):
    return ".".join(str(value >> shift & 255) for shift in (24, 16, 8, 0))


def block_range(block):
    address, _, bits = block.partition("/")
    size = 1 << (32 - int(bits or 32))
    start = number(address) // size * size
    return range(start, start + size)


def merged(blocks):
    """Sorted ranges that do not touch."""
    result = []
    for r in sorted(map(block_range, blocks), key=lambda r: r.start):
        if result and r.start <= result[-1].stop:
            result[-1] = range(result[-1].start, max(result[-1].stop, r.stop))
        else:
            result.append(r)
    return result


def remaining(blocks, excluded):
    holes = merged(excluded)
    for r in merged(blocks):
        start = r.start
        for hole in holes:
            if hole.stop <= start or hole.start >= r.stop:
                continue
            if hole.start > start:
                yield range(start, hole.start)
            start = hole.stop
        if start < r.stop:
            yield range(start, r.stop)


def walk(blocks, excluded, skip, n):
    found = []
    for r in remaining(blocks, excluded):
        found += map(text, r[skip : skip + n - len(found)])
        skip = max(0, skip - len(r))
        if len(found) == n:
            break
    return found


def cover(first, last):
    start, end = number(first), number(last) + 1
    blocks = []
    while start < end:
        # The largest block that starts here: limited by alignment and by room.
        size = start & -start or 1 << 32
        while size > end - start:
            size //= 2
        blocks.append(f"{text(start)}/{33 - size.bit_length()}")
        start += size
    return blocks


def index(block, address):
    r = block_range(block)
    return number(address) - r.start if number(address) in r else None


ACTIONS = {
    "first": lambda block, n: [text(v) for v in block_range(block)[:n]],
    "last": lambda block, n: [text(v) for v in block_range(block)[::-1][:n]],
    "size": lambda block: len(block_range(block)),
    "slice": lambda block, a, b, c: [text(v) for v in block_range(block)[a:b:c]],
    "index": index,
    "walk": walk,
    "count": lambda blocks, excluded: sum(map(len, remaining(blocks, excluded))),
    "cover": cover,
}


def simulate(commands):
    return [ACTIONS[name](*args) for name, *args in commands]
