"""When an answer is over. No models here, so it can be tested with numbers."""

RATE = 16000
SAMPLES = 512
FRAME = SAMPLES / RATE

VOICE = 0.5
# Shorter sounds are clicks and breaths.
MIN_VOICE = 0.15
# A pause this long is worth looking at.
PAUSE = 0.7
# Silence that ends an answer that sounds finished, and one that does not.
DONE = 1.2
GIVE_UP = 5.0
# "Let me think." sounds finished, but is not the answer.
SHORT = 2.5


class Turn:
    """Follows one answer, a frame at a time.

    `push` returns "pause" when the voice has stopped for a moment. The caller
    then says with `judge` whether it sounded finished. "over" ends the answer.
    """

    def __init__(self, hold=False):
        # With hold, only a button ends the answer.
        self.hold = hold
        self.begun = False
        self.silence = 0.0
        self._voice = 0.0
        self._at = 0.0
        # When the voice was first and last heard, in seconds.
        self.first = 0.0
        self.last = 0.0
        self._paused = False
        self._finished = False
        self._over = False

    @property
    def speaking(self):
        return self.begun and self.silence < 0.3

    @property
    def paused(self):
        """Nothing new since the last "pause"."""
        return self._paused

    @property
    def seconds(self):
        """From the first word to the last one so far."""
        return self.last - self.first if self.begun else 0.0

    def judge(self, finished):
        self._finished = finished and self.seconds >= SHORT

    def push(self, probability):
        self._at += FRAME
        if probability >= VOICE:
            self._voice += FRAME
            if self._voice >= MIN_VOICE:
                if not self.begun:
                    self.begun = True
                    self.first = self._at - self._voice
                self.last = self._at
                self.silence = 0.0
                self._paused = self._finished = False
            return None
        self._voice = 0.0
        if not self.begun or self._over:
            return None
        self.silence += FRAME
        if not self._paused and self.silence >= PAUSE:
            self._paused = True
            return "pause"
        if not self.hold and self.silence >= (DONE if self._finished else GIVE_UP):
            self._over = True
            return "over"
        return None
