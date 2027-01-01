"""Runs one test case against the solution in the folder given as argument.

Commands arrive as JSON on stdin. The result leaves on file descriptor 3, so
whatever the solution prints cannot be mistaken for it.
"""

import json
import os
import sys
import traceback


def report(**result):
    out = os.fdopen(3, "w")
    out.write(json.dumps(result))
    out.close()
    sys.stdout.flush()
    sys.stderr.flush()
    # Threads the solution left running must not keep the process alive.
    os._exit(0)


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
    commands = json.load(sys.stdin)
    sys.path.insert(0, work)
    sys.dont_write_bytecode = True
    try:
        import solution

        if not callable(getattr(solution, "simulate", None)):
            report(crash="solution.py has no simulate(commands) function.")
        got = solution.simulate(commands)
        if not isinstance(got, (list, tuple)):
            report(crash="simulate(commands) must return a list with one result per command.")
        json.dumps(got)
    except BaseException as error:
        report(crash=describe(error, work, show_message))
    report(got=got)


# A process pool imports this file again in its workers.
if __name__ == "__main__":
    main()
