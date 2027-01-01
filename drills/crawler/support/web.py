"""A pretend web. Every fetch takes a moment, like a real one."""

import threading
import time
from urllib.parse import urlsplit

DELAY = 0.03


class FetchError(Exception):
    """The page could not be loaded this time."""


_lock = threading.Lock()
_pages = {}
_failures = {}
_fetches = {}
_active = {}
_most = {}


def load(pages, failures=None):
    """Start over with {url: [links]} and {url: times it fails first}."""
    with _lock:
        _pages.clear()
        _pages.update(pages)
        _failures.clear()
        _failures.update(failures or {})
        for counts in (_fetches, _active, _most):
            counts.clear()


def fetch(url):
    """The links on a page. Raises FetchError. A page that is not there has none."""
    host = urlsplit(url).netloc
    with _lock:
        _fetches[url] = _fetches.get(url, 0) + 1
        for key in (host, "all"):
            _active[key] = _active.get(key, 0) + 1
            _most[key] = max(_most.get(key, 0), _active[key])
    time.sleep(DELAY)
    with _lock:
        for key in (host, "all"):
            _active[key] -= 1
        if _failures.get(url, 0) > 0:
            _failures[url] -= 1
            raise FetchError(url)
        return list(_pages.get(url, []))


def report():
    """How the crawl went: [fetches, pages fetched more than once]."""
    with _lock:
        return [sum(_fetches.values()), sum(1 for n in _fetches.values() if n > 1)]


def most_at_once(host="all"):
    """The most fetches that were ever running together."""
    with _lock:
        return _most.get(host, 0)
