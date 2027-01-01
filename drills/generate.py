"""Writes each drill's tests.json from its cases.py and reference solution.

    python3 drills/generate.py           write the files
    python3 drills/generate.py --check   fail if any file is out of date
"""

import json
import os
import runpy
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.realpath(__file__))


def run_reference(drill, commands):
    with tempfile.TemporaryDirectory() as work:
        for folder in ("support", "starter", "reference"):
            source = os.path.join(drill, folder)
            if os.path.isdir(source):
                shutil.copytree(source, work, dirs_exist_ok=True)
        code = (
            "import json, sys; sys.path.insert(0, sys.argv[1]); import solution;"
            "print('\\n' + json.dumps(solution.simulate(json.load(sys.stdin))))"
        )
        done = subprocess.run(
            [sys.executable, "-I", "-B", "-c", code, work],
            input=json.dumps(commands), capture_output=True, text=True, timeout=30,
        )
        if done.returncode:
            raise SystemExit(f"{drill}: the reference failed\n{done.stderr}")
        return json.loads(done.stdout.strip().splitlines()[-1])


def build(drill):
    levels = []
    for level in runpy.run_path(os.path.join(drill, "cases.py"))["LEVELS"]:
        cases = []
        for case in level:
            expected = run_reference(drill, case["commands"])
            if len(expected) != len(case["commands"]):
                raise SystemExit(f"{drill}: {case['name']}: one result per command, please")
            cases.append({"sample": False, **case, "expected": expected})
        levels.append(cases)
    lines = [
        "[\n" + ",\n".join(json.dumps(c, ensure_ascii=False) for c in level) + "\n]"
        for level in levels
    ]
    return "[\n" + ",\n".join(lines) + "\n]\n"


def main():
    check = "--check" in sys.argv
    stale = []
    for name in sorted(os.listdir(HERE)):
        drill = os.path.join(HERE, name)
        if not os.path.isfile(os.path.join(drill, "cases.py")):
            continue
        target = os.path.join(drill, "tests.json")
        text = build(drill)
        current = open(target, encoding="utf-8").read() if os.path.exists(target) else None
        if text == current:
            continue
        stale.append(name)
        if not check:
            with open(target, "w", encoding="utf-8") as f:
                f.write(text)
    if check and stale:
        raise SystemExit("Out of date, run drills/generate.py: " + ", ".join(stale))
    print("Wrote " + ", ".join(stale) if stale else "Up to date")


main()
