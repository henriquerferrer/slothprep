"""Runs the real models. voice/setup.sh runs this at the end, CI does not."""

import base64
import json
import re
import subprocess
import sys
import unittest

from itertools import product

import numpy as np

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

    def as_heard(self, text, voice):
        """Said by a voice, without the silence around it, for the ear."""
        from scipy.signal import resample_poly

        sound = resample_poly(self.say(text, voice).astype(float), 2, 3)
        loud = np.flatnonzero(np.abs(sound) > 300)
        return sound[loud[0] : loud[-1]]

    def hears(self, voice):
        """The words that were lost between saying and hearing."""
        sound = self.as_heard(SENTENCE, voice)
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

    def test_a_word_right_after_a_pause_is_heard(self):
        first = self.as_heard("It was hard.", "alba")
        second = self.as_heard("Two weeks later it was done.", "alba")
        lost = []
        # Where in a piece the word begins is up to chance, so many are tried.
        for lead, gap in product((8000, 9100, 10200), (0.65, 0.7, 0.75)):
            sound = np.concatenate(
                [np.zeros(lead), first, np.zeros(int(gap * 16000)), second]
            )
            sound = np.clip(sound, -32768, 32767).astype("<i2")
            self.ask(op="listen")
            for i in range(0, len(sound), 3200):
                piece = base64.b64encode(sound[i : i + 3200].tobytes()).decode()
                self.ask(op="audio", pcm=piece, hold=True)
            text = " ".join(w for w, _, _ in self.ask(op="finish")["words"])
            if not re.search(r"\b(2|two)\b", text.lower()):
                lost.append((gap, text))
        # The recogniser may get one wrong by itself.
        self.assertLessEqual(len(lost), 1, lost)


if __name__ == "__main__":
    unittest.main()
