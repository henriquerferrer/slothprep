"""python3 -m unittest discover voice"""

import unittest

from turns import FRAME, Turn


def run(turn, seconds, speech):
    """Feeds frames and returns the events with the time they came at."""
    events = []
    for _ in range(round(seconds / FRAME)):
        event = turn.push(0.9 if speech else 0.1)
        if event:
            events.append(event)
    return events


class TurnTest(unittest.TestCase):
    def test_a_finished_answer_ends_soon_after_the_voice_stops(self):
        turn = Turn()
        self.assertEqual(run(turn, 3, True), [])
        self.assertEqual(run(turn, 0.8, False), ["pause"])
        turn.judge(finished=True)
        self.assertEqual(run(turn, 0.6, False), ["over"])

    def test_a_pause_to_think_does_not_end_it(self):
        turn = Turn()
        run(turn, 3, True)
        self.assertEqual(run(turn, 0.8, False), ["pause"])
        turn.judge(finished=False)
        self.assertEqual(run(turn, 3, False), [])
        self.assertEqual(run(turn, 2, True), [])
        self.assertEqual(run(turn, 0.8, False), ["pause"])

    def test_a_long_silence_ends_it_all_the_same(self):
        turn = Turn()
        run(turn, 3, True)
        run(turn, 0.8, False)
        turn.judge(finished=False)
        self.assertEqual(run(turn, 7, False), ["over"])

    def test_it_can_wait_for_the_button_however_long_the_silence(self):
        turn = Turn(hold=True)
        run(turn, 3, True)
        self.assertEqual(run(turn, 60, False), ["pause"])
        run(turn, 2, True)
        self.assertEqual(run(turn, 10, False), ["pause"])

    def test_a_few_words_are_rarely_the_whole_answer(self):
        turn = Turn()
        run(turn, 1.5, True)
        run(turn, 0.8, False)
        turn.judge(finished=True)
        self.assertEqual(run(turn, 2, False), [])
        self.assertEqual(run(turn, 3, False), ["over"])

    def test_silence_before_the_first_word_is_not_an_answer(self):
        turn = Turn()
        self.assertEqual(run(turn, 60, False), [])
        self.assertFalse(turn.begun)

    def test_a_click_is_not_a_voice(self):
        turn = Turn()
        run(turn, 0.06, True)
        self.assertEqual(run(turn, 10, False), [])
        self.assertFalse(turn.begun)

    def test_it_measures_from_the_first_word_to_the_last(self):
        turn = Turn()
        run(turn, 5, False)
        run(turn, 2, True)
        run(turn, 1, False)
        run(turn, 3, True)
        run(turn, 2, False)
        self.assertAlmostEqual(turn.seconds, 6, delta=0.1)


if __name__ == "__main__":
    unittest.main()
