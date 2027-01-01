import threading
from collections import deque
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from urllib.parse import urldefrag, urlsplit

import web

TRIES = 3


def host(url):
    return urlsplit(url).netloc


def fetch(url):
    for _ in range(TRIES):
        try:
            return web.fetch(url)
        except web.FetchError:
            pass
    return None


def crawl_hosts(starts, workers, per_host):
    """One thread decides and the pool only fetches, so `seen` needs no lock."""
    hosts = {host(s) for s in starts}
    seen, found, failed = set(), [], []
    waiting = {h: deque() for h in hosts}
    active = dict.fromkeys(hosts, 0)
    running = {}

    def add(link):
        url = urldefrag(link).url
        if host(url) in hosts and url not in seen:
            seen.add(url)
            waiting[host(url)].append(url)

    for s in starts:
        add(s)
    with ThreadPoolExecutor(workers) as pool:
        while True:
            for h in hosts:
                while waiting[h] and active[h] < per_host and len(running) < workers:
                    url = waiting[h].popleft()
                    running[pool.submit(fetch, url)] = url
                    active[h] += 1
            if not running:
                return [sorted(found), sorted(failed)]
            for done in wait(running, return_when=FIRST_COMPLETED).done:
                url = running.pop(done)
                active[host(url)] -= 1
                links = done.result()
                (failed if links is None else found).append(url)
                for link in links or []:
                    add(link)


def crawl_fast(start, workers):
    return crawl_hosts([start], workers, workers)[0]


def simulate(commands):
    actions = {
        "web": web.load,
        "web_failing": web.load,
        "crawl": lambda start: crawl_fast(start, 1),
        "crawl_fast": crawl_fast,
        "crawl_hosts": crawl_hosts,
        "report": web.report,
        "at_once": lambda limit: 2 <= web.most_at_once() <= limit,
        "host_at_once": lambda h, limit: web.most_at_once(h) <= limit,
    }
    return [actions[name](*args) for name, *args in commands]
