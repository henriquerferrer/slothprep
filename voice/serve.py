"""Answers requests one after the other. Only the standard library.

Every request has an `id`, and every reply repeats it. What was said stays in
memory until the next answer starts and is never written anywhere.

  {"op": "listen"}                        a new answer begins    -> heard
  {"op": "audio", "pcm": base64}          16 kHz, 16 bit, mono   -> heard
     with "hold": true, silence does not end the answer
  {"op": "finish"}                        the answer is over     -> heard
  {"op": "speak", "text": ..., "voice": ...}   -> sound, sound, ..., done
  {"op": "hush"}                          stops speaking         -> done
"""

import base64
import json
import queue
import sys
import threading

from ear import Ear


def serve(lines, reply, models, gone=lambda: None):
    """`lines` are the requests and `reply(id, type, ...)` sends a reply.

    `gone` is called at once when there are no more lines, whatever goes on.
    """
    requests = queue.Queue()
    # Requests to stop speaking that were read and not yet answered.
    hushes = []

    def read():
        for line in lines:
            try:
                request = json.loads(line)
            except ValueError:
                continue
            if request.get("op") == "hush":
                hushes.append(1)
            requests.put(request)
        gone()
        requests.put(None)

    def say(id, text, voice):
        for pcm in models.speak(text, voice):
            if hushes:
                break
            if pcm:
                reply(id, "sound", pcm=base64.b64encode(pcm).decode())
        reply(id, "done")

    threading.Thread(target=read, daemon=True).start()
    ear = None
    while (request := requests.get()) is not None:
        id, op = request.get("id"), request.get("op")
        try:
            if op == "listen":
                ear = Ear(models)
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
