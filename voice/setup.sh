#!/usr/bin/env bash
# Installs the speech program of slothprep: its own Python packages and models,
# all below .slothprep/voice. Run it again after an update. Delete that folder
# to remove everything.
set -euo pipefail
cd "$(dirname "$0")"
root=$(cd .. && pwd)

# Read by Node, so .env means the same here as in the app.
setting() {
	node --env-file-if-exists="$root/.env" \
		-e 'process.stdout.write(process.env[process.argv[1]] || process.argv[2])' "$1" "$2"
}
python=$(setting SLOTHPREP_PYTHON python3)
state=$(setting SLOTHPREP_STATE_DIR .slothprep)
case "$state" in /*) ;; *) state="$root/$state" ;; esac
home="$state/voice"

if [ "$(uname -sm)" != "Darwin arm64" ]; then
	echo "Voice needs a Mac with Apple silicon. Everything else works without it." >&2
	exit 1
fi
if ! "$python" -c 'import sys; sys.exit(sys.version_info < (3, 12))' 2>/dev/null; then
	echo "Voice needs Python 3.12 or newer. Install it, or set SLOTHPREP_PYTHON to its path." >&2
	exit 1
fi

mkdir -p "$home"
rm -f "$home/ready"
"$python" -m venv --clear "$home/env"
echo "Installing the speech packages."
"$home/env/bin/python" -m pip install --quiet --disable-pip-version-check --only-binary :all: --require-hashes -r requirements.txt
export HF_HOME="$home/models" HF_HUB_DISABLE_TELEMETRY=1
"$home/env/bin/python" models.py
echo "Checking that it can speak and hears what it said."
HF_HUB_OFFLINE=1 "$home/env/bin/python" -m unittest -q speech_check
# What the app compares, so it asks for this again after an update.
cat requirements.txt models.py | shasum -a 256 | cut -d' ' -f1 >"$home/ready"
echo "Voice is ready. Restart slothprep if it is running."
