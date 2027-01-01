"""Runs one test case against the solution in the folder given as argument.

Commands arrive as JSON on stdin. The result leaves on file descriptor 3, so
whatever the solution prints cannot be mistaken for it.
"""

import json
import os
import signal
import sys
import time
import traceback


def report(**result):
    out = os.fdopen(3, "w")
    out.write(json.dumps(result))
    out.close()
    sys.stdout.flush()
    sys.stderr.flush()
    # Threads the solution left running must not keep the process alive.
    os._exit(0)


def watch(seconds):
    """Stops everything here when time is up, even if slothprep itself is gone.

    A process of its own, because a solution can keep every thread of this one
    from running. Forked twice, so it is not a child the solution could wait for.
    """
    solution = os.getpid()
    first = os.fork()
    if first:
        os.waitpid(first, 0)
        return
    if os.fork():
        os._exit(0)
    for fd in range(4):
        os.close(fd)
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        time.sleep(0.2)
        try:
            os.kill(solution, 0)
        except OSError:
            break
    os.killpg(0, signal.SIGKILL)


def exact(value):
    """Numbers JavaScript cannot hold arrive as {"$number": "1.0"}."""
    return json.loads(value["$number"]) if value.keys() == {"$number"} else value


def describe(error, work, show_message):
    lines = []
    if isinstance(error, SyntaxError) and error.filename:
        lines.append(f"{os.path.basename(error.filename)}, line {error.lineno}")
    for frame in traceback.extract_tb(error.__traceback__):
        path = os.path.realpath(frame.filename)
        if path.startswith(work + os.sep):
            name = os.path.relpath(path, work)
            lines.append(f"{name}, line {frame.lineno}, in {frame.name}")
    kind = type(error).__name__
    message = error.msg if isinstance(error, SyntaxError) else str(error)
    lines.append(f"{kind}: {message}" if show_message and message else kind)
    return "\n".join(lines[-12:])


def main():
    work = os.path.realpath(sys.argv[1])
    show_message = sys.argv[2] == "sample"
    # slothprep stops it at the limit; this is for when it no longer can.
    watch(float(sys.argv[3]) + 1)
    # Whole lines at once, so they are there when this has to be stopped and
    # threads do not write into each other's.
    sys.stdout.reconfigure(line_buffering=True)
    commands = json.load(sys.stdin, object_hook=exact)
    sys.path.insert(0, work)
    sys.dont_write_bytecode = True
    try:
        import solution

        if not callable(getattr(solution, "simulate", None)):
            report(crash="solution.py has no simulate(commands) function.")
        got = solution.simulate(commands)
        if not isinstance(got, (list, tuple)):
            report(crash="simulate(commands) must return a list with one result per command.")
        try:
            json.dumps(got, allow_nan=False)
        except ValueError:
            report(crash="simulate(commands) returned nan or inf, or a list that contains itself.")
        except TypeError:
            report(crash="simulate(commands) must return plain data: numbers, strings, lists, dictionaries, True, False or None.")
    except BaseException as error:
        report(crash=describe(error, work, show_message))
    report(got=got)


# A process pool imports this file again in its workers.
if __name__ == "__main__":
    main()
