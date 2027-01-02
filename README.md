# slothprep

Interview practice studio, built on [career-ops](https://github.com/career-ops-hq/career-ops).

It reads your career-ops folder and adds the practice side: a story bank with
coverage per competency, a prep page per company, timed multi-level coding
drills with hidden tests, system designs, presentations, and mock interviews, by
text or voice. Each is scored and brings your weak spots back on a schedule. It
runs locally; your data stays in your career-ops folder and nothing is sent
anywhere except through your own Claude Code.

What was built, and in which order, is in `ROADMAP.md`.

## Run

```bash
pnpm install
cp .env.example .env   # set CAREER_OPS_DIR to your career-ops checkout
pnpm dev               # http://localhost:3100
```

To run the built app instead: `pnpm build && pnpm --filter @slothprep/web start`.

The server listens on your machine only and refuses requests from other
websites. To open it from your phone, set `SLOTHPREP_ALLOWED_HOSTS` in `.env` to
the name you reach your Mac by, and start the server with `HOST=0.0.0.0`.

## Mock interviews

Needs [Claude Code](https://code.claude.com), signed in: slothprep runs your own
`claude` command, so it uses your plan and needs no API key. The interviewer
gets the prep page, your CV and the questions; it cannot use tools or see other
files. Sessions are saved to `interview-prep/sessions/` in career-ops.

When it ends, a second, separate Claude call scores it against a fixed rubric.
Code does the counting and throws away any quote you did not say. Your weakest
point comes back later as a new question. You can also import a transcript from
another app, or a real interview you wrote down; those are scored on content
only.

A company page can make a plan: what to practise and which questions to expect,
drawn from the prep file, the posting's requirements, your CV and your stories.
Questions without a source in those files are marked as inferred, and lines that
make a claim from `retracted-claims.md` are left out. Rehearse tells a story back
to you: from memory, in one minute, for another question, against a sceptic, or
from a cold question.

Questions you were asked in real interviews are kept in career-ops' own
`interview-prep/question-bank.md`, each with how it went. When you answer one again
in practice, its mark changes; your words in the file stay as they are. If your
career-ops has the scripts `story-provenance-check.mjs`, `match-star.mjs` and
`weekly-digest.mjs`, slothprep runs them to show which figures in a story your CV
does not have, which story fits a question best, and how the week went.

When a drill is over you can ask for a review of your code. It points at your
lines and never writes code.

After changing the rubric, the prompt or the model, run `just evals`: it scores
fictional interviews whose result is known.

## Talking instead of typing

On a Mac with Apple silicon and Python 3.12 or later, run `just voice-setup`
once. It puts packages and models (3.5 GB) in `.slothprep/voice`; delete that
folder to remove them. Then choose "Out loud" when you start a mock interview, or
use the microphone when you rehearse a story.

The interviewer speaks, listens, and goes on when you have finished. Um and uh
are written down, because they are counted. Your voice is recognised on your Mac,
is kept in memory only and never leaves it; Claude gets the text, as it does when
you type. While you practise, the models take a few gigabytes of memory, and they
are closed after 15 quiet minutes. The microphone switches itself off after three
minutes without a voice.

To use the voice mode of another app instead, copy a briefing from "Use a voice
app instead" and import the transcript afterwards. What you paste there goes to
whoever runs that app.

Speech: [Parakeet](https://huggingface.co/mlx-community/parakeet-tdt-0.6b-v3)
(NVIDIA) and [Pocket TTS](https://huggingface.co/mlx-community/pocket-tts)
(Kyutai), both CC BY 4.0, Silero VAD and Smart Turn, run with
[mlx-audio](https://github.com/Blaizzy/mlx-audio).

## Presentations

Slides are Markdown files in `interview-prep/presentations/`, with a line of
three dashes between slides; add them there or on the page. You talk to them,
with the arrow keys or a clicker, while a panel cuts in with questions. Then you
see which slides you read out word for word, which numbers you said differently
from the slide, time and pace, and what Claude says came across. A talk you
leave in the middle waits in your browser until you go on. Pictures are not shown.
PowerPoint files have to be written out as Markdown first.

## System design

Five steps in 45 minutes: requirements, entities, API, high-level design, deep
dives. Each step opens after Claude has reviewed the one before it: it names what
is still open and asks one question, and never gives the solution. You write the
diagram as [Mermaid](https://mermaid.js.org) text; it is drawn while you type,
and parts that nothing connects to are pointed out. Choose one of ten problems or
bring your own. The finished design is kept with your sessions and scored on
scope, data, the whole, depth, trade-offs and failure.

## Drills

Needs Python 3.10 or later (`SLOTHPREP_PYTHON` picks another one). Your solution
runs as an ordinary program on your machine, with a time limit but no sandbox.
Attempts and the code at every test run are kept in `.slothprep/`.

"Start with an assistant" puts an AI next to your code, as some interviews allow
now. It sees your code but not the task or the tests, and proposes changes that you
apply one by one. Afterwards you see how you used it: what you asked, what you
tested before going on, and how much of the code is yours. These attempts are
counted apart, so they never make you look ready for a drill you do alone.

To add a drill, copy a folder in `drills/`, write `cases.py` and a reference
solution, then run `python3 drills/generate.py`.

## License

MIT. Not affiliated with career-ops.
