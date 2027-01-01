from concurrent.futures import ThreadPoolExecutor

import scorer


def clean(records):
    seen = set()
    result = []
    for record in records:
        key, text = record.get("id"), record.get("text")
        if key is None or key in seen or not isinstance(text, str):
            continue
        text = " ".join(text.split())
        if text:
            seen.add(key)
            result.append([key, text])
    return result


def score_batch(texts):
    """{text: score} for the texts that worked."""
    for _ in range(2):
        try:
            return dict(zip(texts, scorer.score(texts)))
        except scorer.ScoreError:
            pass
    if len(texts) == 1:
        return {}
    half = len(texts) // 2
    return score_batch(texts[:half]) | score_batch(texts[half:])


def score_all(rows, workers):
    texts = list(dict.fromkeys(text for _, text in rows))
    size = scorer.MAX_BATCH
    batches = [texts[i : i + size] for i in range(0, len(texts), size)]
    scores = {}
    with ThreadPoolExecutor(workers) as pool:
        for part in pool.map(score_batch, batches):
            scores |= part
    return scores


class Pipeline:
    def __init__(self):
        self.failed = []
        self.total = 0

    def run(self, records, workers=1):
        rows = clean(records)
        scores = score_all(rows, workers)
        return [[key, scores[text]] for key, text in rows]

    def attempt(self, rows, workers):
        scores = score_all(rows, workers)
        self.failed = [row for row in rows if row[1] not in scores]
        good = [[key, scores[text]] for key, text in rows if text in scores]
        return [good, [key for key, _ in self.failed]]

    def run_safe(self, records, workers):
        rows = clean(records)
        self.total = len(rows)
        return self.attempt(rows, workers)

    def resume(self, workers):
        return self.attempt(self.failed, workers)

    def progress(self):
        return [self.total - len(self.failed), len(self.failed), self.total]


def simulate(commands):
    pipeline = Pipeline()
    actions = {
        "reset": scorer.reset,
        "reset_failing": scorer.reset,
        "clean": clean,
        "run": pipeline.run,
        "run_pool": pipeline.run,
        "calls": scorer.calls,
        "at_once": lambda limit: 2 <= scorer.most_at_once() <= limit,
        "run_safe": pipeline.run_safe,
        "resume": pipeline.resume,
        "progress": pipeline.progress,
    }
    return [actions[name](*args) for name, *args in commands]
