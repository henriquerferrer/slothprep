"""python3 -m unittest discover voice. The models are stand-ins that hear loudness."""

import unittest
from array import array

from ear import Ear
from turns import RATE

LOUD, NOISE = 0.9, 0.3


class Models:
    """Writes every loud stretch down as one word that says how long it was."""

    def __init__(self, sure=0.0):
        self.sure = sure
        self.asked = []

    def detect(self, frame, state):
        samples = array("h", frame)
        return float(sum(map(abs, samples)) / len(samples) > 3000), state

    def finished(self, pcm):
        return self.sure

    def write(self, pcm):
        samples = array("h", pcm)
        self.asked.append(len(samples) / RATE)
        words, start = [], None
        for i in range(0, len(samples) + 160, 160):
            loud = i < len(samples) and abs(samples[i]) > 0.5 * 32767
            if loud and start is None:
                start = i
            if not loud and start is not None:
                words.append([f"{(i - start) / RATE:.1f}", start / RATE, i / RATE])
                start = None
        return words


class Forgetful(Models):
    """Passes over every second sentence when it hears more than one at once."""

    def write(self, pcm):
        return super().write(pcm)[::2]


class EarTest(unittest.TestCase):
    def setUp(self):
        self.models = Models()
        self.ear = Ear(self.models)
        self.ear.turn.hold = True
        self.held = b""

    def add(self, *stretches, piece=0.2):
        """Sends (seconds, loudness) in pieces, as the browser does."""
        size = int(piece * RATE) * 2
        for seconds, loud in stretches:
            self.held += array("h", [int(loud * 32767)] * int(seconds * RATE)).tobytes()
        while len(self.held) >= size:
            self.ear.add(self.held[:size])
            self.held = self.held[size:]

    def said(self):
        return [w for w, _, _ in self.ear.heard()["words"]]

    def test_nothing_is_lost_around_a_pause(self):
        for gap in range(60, 130, 5):
            for before in (0.5, 0.57, 0.63):
                with self.subTest(gap=gap / 100, before=before):
                    self.setUp()
                    self.add((before, 0), (1, LOUD), (gap / 100, 0), (1, LOUD), (1, 0))
                    self.ear.finish()
                    self.assertEqual(self.said(), ["1.0", "1.0"])

    def test_the_first_word_is_whole(self):
        self.add((7, 0), (1, LOUD), (1, 0))
        self.ear.finish()
        self.assertEqual(self.said(), ["1.0"])

    def test_the_last_word_is_whole_when_it_is_stopped_at_once(self):
        self.add((1, LOUD), (1, 0), (1, LOUD))
        self.ear.finish()
        self.assertEqual(self.said(), ["1.0", "1.0"])

    def test_a_noise_is_neither_an_answer_nor_its_end(self):
        self.models.sure = 1.0
        self.ear.turn.hold = False
        self.add((3, NOISE), (6, 0))
        self.assertFalse(self.ear.over)
        self.assertEqual(self.said(), [])
        self.add((3, LOUD), (2, 0))
        self.assertTrue(self.ear.over)
        self.assertEqual(self.said(), ["3.0"])
        self.assertAlmostEqual(self.ear.heard()["seconds"], 3, delta=0.1)

    def test_a_word_right_after_a_noise_is_whole(self):
        self.ear.turn.hold = False
        for silence in (4.8, 4.9, 5.0, 5.1, 5.2):
            with self.subTest(silence=silence):
                self.setUp()
                self.ear.turn.hold = False
                self.add((1, NOISE), (silence, 0), (1, LOUD), (0.2, 0), piece=0.1)
                self.ear.finish()
                self.assertEqual(self.said(), ["1.0"])

    def test_a_noise_later_on_is_no_speaking_time(self):
        self.add((1, 0), (3, LOUD), (20, 0), (0.3, NOISE), (1, 0))
        self.ear.finish()
        self.assertEqual(self.said(), ["3.0"])
        self.assertAlmostEqual(self.ear.heard()["seconds"], 3, delta=0.1)

    def test_a_sentence_that_was_passed_over_is_heard_again(self):
        self.ear = Ear(Forgetful())
        self.ear.turn.hold = True
        self.add((1, LOUD), (0.5, 0), (2, LOUD), (0.5, 0), (3, LOUD), (1, 0))
        self.ear.finish()
        self.assertEqual(self.said(), ["1.0", "2.0", "3.0"])
        for (_, start, end), (a, b) in zip(self.ear.heard()["words"], ((0, 1), (1.5, 3.5), (4, 7))):
            self.assertAlmostEqual(start, a, delta=0.1)
            self.assertAlmostEqual(end, b, delta=0.1)
        # Also in an answer that had a long silence before it.
        self.setUp()
        self.ear = Ear(Forgetful())
        self.ear.turn.hold = True
        self.add((20.1, 0), (1, LOUD), (9, 0), (1, LOUD), (0.5, 0), (2, LOUD))
        self.ear.finish()
        self.assertEqual(self.said(), ["1.0", "1.0", "2.0"])

    def test_what_was_heard_is_not_looked_at_twice(self):
        self.add((2, LOUD), (0.5, 0), (2, LOUD), (1, 0), (0.2, NOISE), (1, 0))
        self.ear.finish()
        self.assertEqual(self.said(), ["2.0", "2.0"])
        self.assertEqual(len(self.models.asked), 2)

    def test_silence_is_neither_kept_nor_looked_through(self):
        self.add((3, LOUD), (300, 0))
        self.assertLess(len(self.ear.audio) / 2 / RATE, 10)
        self.add((3, LOUD))
        self.ear.finish()
        self.assertLess(max(self.models.asked), 6)
        heard = self.ear.heard()
        self.assertEqual(self.said(), ["3.0", "3.0"])
        self.assertAlmostEqual(heard["words"][1][1], 303, delta=0.1)
        self.assertAlmostEqual(heard["seconds"], 306, delta=0.1)

    def test_someone_who_never_pauses_is_written_down_all_the_same(self):
        for _ in range(12):
            self.add((2, LOUD), (0.3, 0))
        heard = self.ear.heard()
        self.assertGreaterEqual(len(heard["words"]), 5)
        self.assertGreater(heard["seconds"], 26)
        self.ear.finish()
        self.assertEqual(self.said(), ["2.0"] * 12)
        self.assertLess(max(self.models.asked), 20)

    def test_the_time_runs_before_there_are_words(self):
        self.add((1, 0), (5, LOUD))
        heard = self.ear.heard()
        self.assertEqual(heard["words"], [])
        self.assertAlmostEqual(heard["seconds"], 5, delta=0.3)


if __name__ == "__main__":
    unittest.main()
