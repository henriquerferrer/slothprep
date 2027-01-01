"""Runs the real models. voice/setup.sh runs this at the end, CI does not."""

import base64
import json
import re
import subprocess
import sys
import unittest

from collections import namedtuple

import numpy as np

from sidecar import Ear
from turns import RATE

Token = namedtuple("Token", "text start end")
Sentence = namedtuple("Sentence", "tokens")
Result = namedtuple("Result", "sentences")
Sure = namedtuple("Sure", "probability")

SENTENCE = "I moved the payments service to a new queue, and nobody noticed."


def words(text):
    return re.findall(r"[a-z]+", text.lower())


class SpeechTest(unittest.TestCase):
    def setUp(self):
        self.program = subprocess.Popen(
            [sys.executable, "sidecar.py"],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
        )
        self.assertEqual(self.read()["type"], "ready")

    def tearDown(self):
        self.program.stdin.close()
        self.assertEqual(self.program.wait(10), 0)
        self.program.stdout.close()

    def read(self):
        return json.loads(self.program.stdout.readline())

    def ask(self, **request):
        self.program.stdin.write(json.dumps({"id": 1, **request}) + "\n")
        self.program.stdin.flush()
        return self.read()

    def say(self, text, voice):
        parts = []
        reply = self.ask(op="speak", text=text, voice=voice)
        while reply["type"] == "sound":
            parts.append(np.frombuffer(base64.b64decode(reply["pcm"]), dtype="<i2"))
            reply = self.read()
        self.assertEqual(reply["type"], "done")
        return np.concatenate(parts)

    def hears(self, voice):
        """The words that were lost between saying and hearing."""
        from scipy.signal import resample_poly

        sound = resample_poly(self.say(SENTENCE, voice).astype(float), 2, 3)
        sound = np.concatenate([np.zeros(8000), sound, np.zeros(16000 * 6)])
        sound = np.clip(sound, -32768, 32767).astype("<i2")
        heard = self.ask(op="listen")
        for i in range(0, len(sound), 4000):
            piece = base64.b64encode(sound[i : i + 4000].tobytes()).decode()
            heard = self.ask(op="audio", pcm=piece)
            if heard["over"]:
                break
        self.assertTrue(heard["over"])
        times = [(a, b) for _, a, b in heard["words"]]
        self.assertEqual(times, sorted(times))
        self.assertTrue(all(a <= b for a, b in times))
        self.assertAlmostEqual(heard["seconds"], times[-1][1] - times[0][0], delta=0.2)
        # "payment" for "payments" is no loss.
        said = {w[:4] for w in words(" ".join(w for w, _, _ in heard["words"]))}
        return [w for w in words(SENTENCE) if w[:4] not in said]

    def test_it_hears_what_it_says_in_every_voice(self):
        from models import VOICES

        for voice in VOICES:
            with self.subTest(voice=voice):
                # A voice never says it the same way twice, so it has two tries.
                lost = self.hears(voice)
                if len(lost) > 2:
                    lost = self.hears(voice)
                self.assertLessEqual(len(lost), 2, lost)


class Said:
    """Stands in for the recogniser: one word for every loud second."""

    def __init__(self):
        self.asked = []

    def generate(self, audio):
        sound = np.array(audio)
        self.asked.append(len(sound) / RATE)
        words = [
            Token(" word", i / RATE, (i + RATE) / RATE)
            for i in range(0, len(sound) - RATE + 1, RATE)
            if np.abs(sound[i : i + RATE]).mean() > 0.4
        ]
        return Result([Sentence(words)])


class Detect:
    def initial_state(self, sample_rate):
        return None

    def feed(self, frame, state, sample_rate):
        return float(np.abs(frame).mean() > 0.1), None


class Finished:
    def predict_endpoint(self, audio, sample_rate):
        return Sure(0.0)


class EarTest(unittest.TestCase):
    """Long silences and noises, with stand-ins that hear loudness."""

    def setUp(self):
        self.hear = Said()
        self.ear = Ear(self.hear, Detect(), Finished())
        self.ear.turn.hold = True

    def add(self, seconds, loud):
        for _ in range(round(seconds * 10)):
            sound = np.full(RATE // 10, int(loud * 32767), dtype="<i2")
            self.ear.add(sound.tobytes())

    def test_a_noise_later_on_is_no_speaking_time(self):
        self.add(1, 0)
        self.add(3, 0.9)
        self.add(20, 0)
        self.add(0.3, 0.3)
        self.add(1, 0)
        self.ear.finish()
        heard = self.ear.heard()
        self.assertEqual(len(heard["words"]), 3)
        self.assertAlmostEqual(heard["seconds"], 3, delta=0.4)

    def test_silence_is_neither_kept_nor_looked_through(self):
        self.add(3, 0.9)
        self.add(300, 0)
        self.assertLess(len(self.ear.audio), 10 * RATE)
        self.add(3, 0.9)
        self.ear.finish()
        self.assertLess(max(self.hear.asked), 6)
        heard = self.ear.heard()
        self.assertEqual(len(heard["words"]), 6)
        self.assertAlmostEqual(heard["words"][3][1], 303, delta=1)
        self.assertAlmostEqual(heard["seconds"], 306, delta=1)


if __name__ == "__main__":
    unittest.main()
