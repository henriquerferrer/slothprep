"""One answer: what was heard so far and whether it is over.

Only the standard library, so it can be tested without the models. Sound is
16 bit mono at RATE, as bytes. `models` has three functions:

  detect(frame, state) -> (how likely it is a voice, state)
  finished(pcm)        -> how finished that sounds, from 0 to 1
  write(pcm)           -> [[word, start, end], ...] in seconds from its start
"""

from turns import FRAME, MIN_VOICE, RATE, SAMPLES, VOICE, Turn

FINISHED_AT = 0.8
# What the turn model looks at, and what goes before the first loud frame.
LOOK_BACK = 8 * RATE
LEAD = int(0.3 * RATE)
# After this long without a pause, a short one is enough to write something
# down. Otherwise a fluent speaker sees nothing, and a failure loses it all.
FLUENT = 12 * RATE
BREATH = 0.2
BYTES = 2
# The recogniser sometimes passes over a short sentence next to another one. So a
# stretch this long, in seconds, with a voice but hardly a word is heard again
# alone. Few words are fine: people draw them out.
STRETCH = 0.4
COVERED = 0.25
# A shorter silence belongs to the stretch.
GAP = 0.2
# What is heard alone needs silence around it.
ROOM = bytes(int(0.3 * RATE) * BYTES)


class Ear:
    def __init__(self, models):
        self.models = models
        self.turn = Turn()
        self.state = None
        self.audio = bytearray()
        # Counted in samples. Everything before it went through the detector.
        self.seen = 0
        # Silence from before the first word that was thrown away.
        self.dropped = 0
        # Up to here it has been written down.
        self.written = 0
        self.words = []
        # Where there was a voice that is not written down yet, in seconds.
        self.voiced = []
        self.over = False

    def part(self, start, end):
        return bytes(self.audio[max(0, start) * BYTES : end * BYTES])

    def add(self, pcm):
        self.audio += pcm
        while not self.over and (self.seen + SAMPLES) * BYTES <= len(self.audio):
            frame = self.part(self.seen, self.seen + SAMPLES)
            self.seen += SAMPLES
            p, self.state = self.models.detect(frame, self.state)
            if p >= VOICE:
                self.voice_until((self.dropped + self.seen) / RATE)
            event = self.turn.push(p)
            if event == "pause":
                sure = self.models.finished(self.part(self.seen - LOOK_BACK, self.seen))
                self.turn.judge(sure >= FINISHED_AT)
                # The next word may have begun already, too softly to be noticed.
                self.write(self.seen - LEAD)
            elif event == "over":
                # Sounds that were no words are not an answer.
                if self.words:
                    self.over = True
                else:
                    self.restart()
            elif self.breathing and self.seen - self.written > FLUENT:
                self.write(self.seen - int(BREATH / 2 * RATE))
        # The voice may have begun just now.
        keep = self.seen - int((MIN_VOICE + FRAME) * RATE) - LEAD
        if not self.turn.begun:
            self.forget(keep)
            self.written = 0
        elif self.turn.paused:
            # Silence holds no words, and a long one takes long to look through.
            self.written = max(self.written, keep)
            self.forget(min(self.written, self.seen - LOOK_BACK))

    def voice_until(self, now):
        if self.voiced and now - FRAME - self.voiced[-1][1] < GAP:
            self.voiced[-1][1] = now
        else:
            self.voiced.append([now - FRAME, now])

    @property
    def breathing(self):
        return self.turn.begun and not self.turn.paused and self.turn.silence >= BREATH

    def forget(self, samples):
        """Drops what is no longer needed from the beginning."""
        drop = max(0, samples)
        del self.audio[: drop * BYTES]
        self.seen -= drop
        self.written -= drop
        self.dropped += drop

    def restart(self):
        """Forgets a noise that was taken for an answer."""
        self.turn = Turn(self.turn.hold)
        self.voiced = []
        del self.audio[: self.seen * BYTES]
        self.seen = self.written = self.dropped = 0

    def write(self, end):
        """Writes down what came since the last time."""
        if end - self.written >= RATE * 0.2:
            until = (self.dropped + end) / RATE
            words = self.understood(self.part(self.written, end), self.dropped + self.written)
            for start, stop in self.voiced:
                if start < until and stop - start >= STRETCH:
                    words = self.heard_again(words, start, min(stop, until))
            self.words += words
        self.voiced = [v for v in self.voiced if v[1] * RATE > self.dropped + end]
        self.written = max(self.written, end)

    def understood(self, pcm, offset):
        """Words with their times. `offset` is where `pcm` begins, in samples."""
        # The recogniser counts silence before and after as part of a word, so
        # times are kept to where there was a voice.
        first, last = self.turn.first, self.turn.last

        def within(t):
            return round(min(max(t + offset / RATE, first), last), 2)

        return [
            [word, within(start), within(stop)]
            for word, start, stop in self.models.write(pcm)
            if word
        ]

    def heard_again(self, words, start, stop):
        """The words, with those of a stretch that was passed over."""
        inside = [w for w in words if start <= (w[1] + w[2]) / 2 <= stop]
        covered = sum(min(w[2], stop) - max(w[1], start) for w in inside)
        if covered >= COVERED * (stop - start):
            return words
        a = int((start - 0.1) * RATE) - self.dropped
        b = int((stop + 0.1) * RATE) - self.dropped
        again = self.understood(
            ROOM + self.part(a, b) + ROOM, self.dropped + max(0, a) - len(ROOM) // BYTES
        )
        if len(again) <= len(inside):
            return words
        rest = [w for w in words if w not in inside]
        return sorted(rest + again, key=lambda w: w[1])

    def finish(self):
        if self.turn.begun and not self.turn.paused and not self.over:
            self.write(len(self.audio) // BYTES)
        self.over = True

    @property
    def seconds(self):
        """From the first word to the last. Other sounds do not count."""
        if not self.words:
            return 0.0 if self.over or self.turn.paused else self.turn.seconds
        if self.over or self.turn.paused:
            return self.words[-1][2] - self.words[0][1]
        return self.turn.last - self.words[0][1]

    def heard(self):
        return {
            "speaking": self.turn.speaking,
            "over": self.over,
            "words": self.words,
            "seconds": round(self.seconds, 1),
        }
