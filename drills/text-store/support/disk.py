"""One file on a pretend disk. It holds text and nothing else."""

_text = None


def write(text):
    global _text
    if type(text) is not str:
        raise TypeError("the disk only holds str")
    _text = text


def read():
    """The text last written, or None."""
    return _text


def damage(position):
    """Change one character. Negative positions count from the end."""
    global _text
    i = position % len(_text)
    _text = _text[:i] + ("#" if _text[i] != "#" else "%") + _text[i + 1 :]


def cut(length):
    """Lose everything after the first `length` characters."""
    global _text
    _text = _text[:length]
