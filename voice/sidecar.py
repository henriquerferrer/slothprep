"""Hears and speaks for slothprep: serve.py with the real models.

One JSON object per line on stdin and stdout, no network.
"""

import json
import os
import sys

# Libraries print. Only replies may reach slothprep.
replies = os.fdopen(os.dup(1), "w", encoding="utf-8")
os.dup2(2, 1)

import mlx.core as mx  # noqa: E402
import numpy as np  # noqa: E402

from ear import Ear  # noqa: E402
from models import VOICES, load  # noqa: E402
from serve import serve  # noqa: E402
from turns import RATE, SAMPLES  # noqa: E402

SPEECH_RATE = 24000


def reply(id, type, **rest):
    replies.write(json.dumps({"id": id, "type": type, **rest}) + "\n")
    replies.flush()


def samples(pcm):
    return np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768


class Models:
    def __init__(self):
        self.hear, self.voice, self.detector, self.turn = load()

    def detect(self, frame, state):
        if state is None:
            state = self.detector.initial_state(sample_rate=RATE)
        p, state = self.detector.feed(samples(frame), state, sample_rate=RATE)
        return float(np.array(p).reshape(-1)[0]), state

    def finished(self, pcm):
        return self.turn.predict_endpoint(samples(pcm), sample_rate=RATE).probability

    def write(self, pcm):
        words = []
        result = self.hear.generate(mx.array(samples(pcm)))
        for token in (t for s in result.sentences for t in s.tokens):
            if token.text.startswith(" ") or not words:
                words.append([token.text.strip(), token.start, token.end])
            else:
                words[-1][0] += token.text
                words[-1][2] = token.end
        return words

    def speak(self, text, voice):
        for part in self.voice.generate(
            text=text,
            voice=voice if voice in VOICES else VOICES[0],
            stream=True,
            streaming_interval=0.3,
        ):
            sound = np.clip(np.array(part.audio).reshape(-1), -1, 1)
            yield (sound * 32767).astype("<i2").tobytes()


def main():
    # Otherwise it keeps gigabytes it may need again.
    mx.set_cache_limit(512 << 20)
    models = Models()
    # The first call of a model is slow, so it happens before anyone waits.
    for _ in models.speak("Hello there.", VOICES[0]):
        pass
    Ear(models).add(bytes(SAMPLES * 2))
    reply(0, "ready", rate=SPEECH_RATE)
    # When slothprep is gone, nothing has to be finished.
    serve(sys.stdin, reply, models, gone=lambda: os._exit(0))


if __name__ == "__main__":
    main()
