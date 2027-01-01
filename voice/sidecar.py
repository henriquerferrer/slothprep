"""Hears and speaks for slothprep.

One JSON object per line on stdin and stdout, no network. Every request has an
`id`, and every reply repeats it. What was said stays in memory until the next
answer starts and is never written anywhere.

  {"op": "listen"}                        a new answer begins    -> heard
  {"op": "audio", "pcm": base64}          16 kHz, 16 bit, mono   -> heard
     with "hold": true, silence does not end the answer
  {"op": "finish"}                        the answer is over     -> heard
  {"op": "speak", "text": ..., "voice": ...}   -> sound, sound, ..., done
  {"op": "hush"}                          stops speaking         -> done
"""

import base64
import json
import os
import queue
import sys
import threading

# Libraries print. Only replies may reach slothprep.
replies = os.fdopen(os.dup(1), "w", encoding="utf-8")
os.dup2(2, 1)

import numpy as np  # noqa: E402

from turns import FRAME, MIN_VOICE, RATE, SAMPLES, Turn  # noqa: E402

FINISHED_AT = 0.8
# What the turn model looks at, and what goes before the first loud frame.
LOOK_BACK = 8 * RATE
LEAD = int(0.3 * RATE)
SPEECH_RATE = 24000


def reply(id, type, **rest):
    replies.write(json.dumps({"id": id, "type": type, **rest}) + "\n")
    replies.flush()


def words_of(result, offset, first, last):
    """Words with the time each was said, in seconds from the start.

    The recogniser counts silence before and after as part of a word, so times
    are kept to where there was a voice.
    """
    words = []
    for token in (t for s in result.sentences for t in s.tokens):
        if token.text.startswith(" ") or not words:
            words.append([token.text.strip(), token.start + offset, token.end + offset])
        else:
            words[-1][0] += token.text
            words[-1][2] = token.end + offset

    def within(t):
        return round(min(max(t, first), last), 2)

    return [[w, within(a), within(b)] for w, a, b in words if w]


class Ear:
    """One answer: what was heard so far and whether it is over."""

    def __init__(self, hear, detect, finished):
        self.hear, self.detect, self.finished = hear, detect, finished
        self.turn = Turn()
        self.state = detect.initial_state(sample_rate=RATE)
        self.audio = np.zeros(0, dtype=np.float32)
        self.seen = 0
        # Silence from before the first word that was thrown away.
        self.dropped = 0
        # Up to here it has been written down.
        self.written = 0
        self.words = []
        self.over = False

    def add(self, pcm):
        new = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
        self.audio = np.concatenate([self.audio, new])
        while not self.over and self.seen + SAMPLES <= len(self.audio):
            frame = self.audio[self.seen : self.seen + SAMPLES]
            self.seen += SAMPLES
            p, self.state = self.detect.feed(frame, self.state, sample_rate=RATE)
            event = self.turn.push(float(np.array(p).reshape(-1)[0]))
            if event == "pause":
                recent = self.audio[max(0, self.seen - LOOK_BACK) : self.seen]
                sure = self.finished.predict_endpoint(recent, sample_rate=RATE)
                self.turn.judge(sure.probability >= FINISHED_AT)
                self.write()
            elif event == "over":
                # Sounds that were no words are not an answer.
                if self.words:
                    self.over = True
                else:
                    self.restart()
        # The voice may have begun just now.
        keep = self.seen - int((MIN_VOICE + FRAME) * RATE) - LEAD
        if not self.turn.begun:
            self.forget(keep)
            self.written = 0
        elif self.turn.paused:
            # Silence holds no words, and a long one takes long to look through.
            self.written = max(self.written, keep)
            self.forget(min(self.written, self.seen - LOOK_BACK))

    def forget(self, samples):
        """Drops what is no longer needed from the beginning."""
        drop = max(0, samples)
        self.audio = self.audio[drop:]
        self.seen -= drop
        self.written -= drop
        self.dropped += drop

    def restart(self):
        """Forgets a noise that was taken for an answer."""
        self.turn = Turn(self.turn.hold)
        self.audio = self.audio[self.seen :]
        self.seen = self.written = self.dropped = 0

    def write(self):
        """Writes down what came since the last pause."""
        import mlx.core as mx

        new = self.audio[self.written :]
        if len(new) >= RATE * 0.2:
            result = self.hear.generate(mx.array(new))
            offset = (self.dropped + self.written) / RATE
            self.words += words_of(result, offset, self.turn.first, self.turn.last)
        self.written = len(self.audio)

    def finish(self):
        if self.turn.begun and not self.turn.paused and not self.over:
            self.write()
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


def main():
    from models import VOICES, load

    import mlx.core as mx

    # Otherwise it keeps gigabytes it may need again.
    mx.set_cache_limit(512 << 20)
    hear, speak, detect, finished = load()
    requests = queue.Queue()
    # Requests to stop speaking that were read and not yet answered.
    hushes = []

    def read():
        for line in sys.stdin:
            try:
                request = json.loads(line)
            except ValueError:
                continue
            if request.get("op") == "hush":
                hushes.append(1)
            requests.put(request)
        # slothprep is gone.
        os._exit(0)

    def say(id, text, voice):
        for part in speak.generate(
            text=text,
            voice=voice if voice in VOICES else VOICES[0],
            stream=True,
            streaming_interval=0.3,
        ):
            if hushes:
                break
            sound = np.clip(np.array(part.audio).reshape(-1), -1, 1)
            if len(sound):
                pcm = (sound * 32767).astype("<i2").tobytes()
                reply(id, "sound", pcm=base64.b64encode(pcm).decode())
        reply(id, "done")

    ear = None
    # The first call of a model is slow, so it happens before anyone waits.
    for _ in speak.generate(text="Hello there.", voice=VOICES[0]):
        pass
    Ear(hear, detect, finished).add(bytes(SAMPLES * 2))
    threading.Thread(target=read, daemon=True).start()
    reply(0, "ready", rate=SPEECH_RATE)

    while True:
        request = requests.get()
        id, op = request.get("id"), request.get("op")
        try:
            if op == "listen":
                ear = Ear(hear, detect, finished)
                reply(id, "heard", **ear.heard())
            elif op in ("audio", "finish") and ear:
                if op == "audio":
                    ear.turn.hold = bool(request.get("hold"))
                    ear.add(base64.b64decode(request["pcm"]))
                else:
                    ear.finish()
                reply(id, "heard", **ear.heard())
            elif op == "speak":
                if hushes:
                    reply(id, "done")
                else:
                    say(id, request["text"], request.get("voice"))
            elif op == "hush":
                # Everything asked before this has been skipped by now.
                hushes.pop()
                reply(id, "done")
            else:
                reply(id, "error")
        except Exception as error:
            # Names the kind only: the text could repeat what was said.
            print(type(error).__name__, file=sys.stderr)
            reply(id, "error")


if __name__ == "__main__":
    main()
