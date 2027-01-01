"""python3 -m unittest discover voice. Requests and replies, without models."""

import base64
import json
import queue
import threading
import unittest

from serve import serve
from test_ear import Models
from turns import RATE

SECOND = base64.b64encode(b"\x00\x70" * RATE).decode()


class Talking(Models):
    """Speaks in ten parts, and is told something after the third."""

    def __init__(self, then=None):
        super().__init__()
        self.then = then
        self.parts = 0

    def speak(self, text, voice):
        if text == "broken":
            raise ValueError("SECRET")
        for i in range(10):
            self.parts += 1
            yield bytes([i])
            if i == 2 and self.then:
                self.then()


class Requests:
    """Lines that arrive while others are worked on."""

    def __init__(self):
        self.lines = queue.Queue()

    def send(self, **request):
        self.lines.put(json.dumps(request))

    def __iter__(self):
        return iter(self.lines.get, None)


def run(models, requests):
    replies = []
    requests.lines.put(None)
    serve(iter(requests), lambda id, type, **rest: replies.append((id, type, rest)), models)
    return replies


class ServeTest(unittest.TestCase):
    def setUp(self):
        self.requests = Requests()

    def kinds(self, models):
        return [(id, type) for id, type, _ in run(models, self.requests)]

    def test_every_request_has_its_replies(self):
        self.requests.send(id=1, op="audio", pcm=SECOND)
        self.requests.send(id=2, op="listen")
        self.requests.send(id=3, op="audio", pcm=SECOND, hold=True)
        self.requests.send(id=4, op="finish")
        self.requests.lines.put("no json")
        self.requests.send(id=5, op="other")
        self.requests.send(id=6, op="speak", text="Hi", voice="alba")
        self.assertEqual(
            self.kinds(Talking()),
            [(1, "error"), (2, "heard"), (3, "heard"), (4, "heard"), (5, "error")]
            + [(6, "sound")] * 10
            + [(6, "done")],
        )

    def test_hush_stops_what_is_said_and_what_waits(self):
        def hush():
            self.requests.send(id=8, op="hush")
            self.requests.send(id=9, op="speak", text="After", voice="alba")
            self.requests.lines.put(None)
            self.seen.wait(2)

        self.seen = threading.Event()
        models = Talking(hush)
        self.requests.send(id=1, op="speak", text="Long", voice="alba")
        self.requests.send(id=2, op="speak", text="Waiting", voice="alba")
        replies = []

        def reply(id, type, **rest):
            replies.append((id, type))

        lines = iter(self.requests)

        def watched():
            for line in lines:
                yield line
                # Asked for the next one, so this one was taken in.
                if '"id": 9' in line:
                    self.seen.set()

        models_then = models.then
        models.then = lambda: (setattr(models, "then", None), models_then())
        serve(watched(), reply, models)
        self.assertEqual(replies.count((1, "sound")), 3)
        self.assertEqual(replies.count((2, "sound")), 0)
        self.assertIn((1, "done"), replies)
        self.assertIn((2, "done"), replies)
        self.assertIn((8, "done"), replies)
        # What was asked afterwards is said.
        self.assertEqual(replies.count((9, "sound")), 10)

    def test_the_end_of_the_requests_is_told_at_once(self):
        # slothprep is gone, and a long speech has nobody left to hear it.
        ended = threading.Event()
        told = []
        models = Talking(lambda: told.append(ended.wait(2)))
        self.requests.send(id=1, op="speak", text="Long", voice="alba")
        self.requests.lines.put(None)
        serve(iter(self.requests), lambda *a, **b: None, models, gone=ended.set)
        self.assertEqual(told, [True])

    def test_an_error_names_no_words(self):
        self.requests.send(id=1, op="speak", text="broken", voice="alba")
        self.requests.send(id=2, op="listen")
        replies = run(Talking(), self.requests)
        self.assertEqual([r[:2] for r in replies], [(1, "error"), (2, "heard")])
        self.assertNotIn("SECRET", str(replies))


if __name__ == "__main__":
    unittest.main()
