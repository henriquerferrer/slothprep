import zlib

import disk

# Every value is a one-letter type, a length, a colon and that many characters,
# so nothing inside a value can be mistaken for the format.


def encode(value):
    if value is None:
        kind, body = "n", ""
    elif isinstance(value, bool):
        kind, body = "b", "1" if value else "0"
    elif isinstance(value, int):
        kind, body = "i", str(value)
    elif isinstance(value, float):
        kind, body = "f", value.hex()
    elif isinstance(value, str):
        kind, body = "s", value
    elif isinstance(value, list):
        kind, body = "l", "".join(map(encode, value))
    else:
        kind, body = "d", "".join(encode(k) + encode(v) for k, v in value.items())
    return f"{kind}{len(body)}:{body}"


def decode(text, at=0):
    colon = text.index(":", at)
    end = colon + 1 + int(text[at + 1 : colon])
    kind, body = text[at], text[colon + 1 : end]
    if kind == "n":
        return None, end
    if kind == "b":
        return body == "1", end
    if kind == "i":
        return int(body), end
    if kind == "f":
        return float.fromhex(body), end
    if kind == "s":
        return body, end
    items, i = [], 0
    while i < len(body):
        item, i = decode(body, i)
        items.append(item)
    if kind == "d":
        return dict(zip(items[::2], items[1::2])), end
    return items, end


def checksum(text):
    return f"{zlib.crc32(text.encode('utf-8', 'surrogatepass')):08x}"


def simulate(commands):
    store = {}
    results = []
    for name, *args in commands:
        result = None
        if name == "set":
            store[args[0]] = args[1]
        elif name == "get":
            result = store.get(args[0])
        elif name == "save":
            body = encode(store)
            disk.write(checksum(body) + body)
        elif name == "wipe":
            store = {}
        elif name == "load":
            text = disk.read()
            if text is not None:
                if checksum(text[8:]) != text[:8]:
                    result = "damaged"
                else:
                    store = decode(text[8:])[0]
                    result = len(store)
        elif name == "damage":
            disk.damage(*args)
        elif name == "cut":
            disk.cut(*args)
        results.append(result)
    return results
