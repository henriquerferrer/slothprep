import re
from collections import Counter

SAVED = re.compile(r"([0-9]+),([0-9]+),([0-9]+),([A-Z]+):((?:[0-9]+(?:,[0-9]+)*)?)")


class Game:
    def __init__(self, columns, rows, needed, players):
        self.setup = (columns, rows, needed, players)
        self.columns, self.rows, self.needed, self.players = self.setup
        self.stacks = [[] for _ in range(columns)]
        self.moves = []
        self.undone = []
        self.winner = None

    def over(self):
        return self.winner is not None or len(self.moves) == self.columns * self.rows

    def turn(self):
        return None if self.over() else self.players[len(self.moves) % len(self.players)]

    def piece(self, column, row):
        if 0 <= column < self.columns and 0 <= row < len(self.stacks[column]):
            return self.stacks[column][row]
        return None

    def wins(self, column):
        """Did the top piece of this column complete a line?"""
        row = len(self.stacks[column]) - 1
        player = self.piece(column, row)
        for dx, dy in ((1, 0), (0, 1), (1, 1), (1, -1)):
            length = 1
            for sign in (1, -1):
                step = sign
                while self.piece(column + dx * step, row + dy * step) == player:
                    length += 1
                    step += sign
            if length >= self.needed:
                return True
        return False

    def refusal(self, column):
        if self.over():
            return "game over"
        if not 0 <= column < self.columns:
            return "no such column"
        if len(self.stacks[column]) == self.rows:
            return "column full"
        return None

    def play(self, column):
        player = self.turn()
        self.stacks[column].append(player)
        self.moves.append(column)
        if self.wins(column):
            self.winner = player

    def drop(self, column):
        refused = self.refusal(column)
        if refused:
            return refused
        self.play(column)
        self.undone.clear()
        if self.winner:
            return f"won {self.winner}"
        return "draw" if self.over() else f"next {self.turn()}"

    def undo(self, n):
        n = min(n, len(self.moves))
        for _ in range(n):
            column = self.moves.pop()
            self.stacks[column].pop()
            self.undone.append(column)
            self.winner = None
        return n

    def redo(self, n):
        n = min(n, len(self.undone))
        for _ in range(n):
            self.play(self.undone.pop())
        return n

    def board(self):
        return [
            "".join(self.piece(c, r) or "." for c in range(self.columns))
            for r in reversed(range(self.rows))
        ]

    def board_at(self, n):
        if n > len(self.moves):
            return None
        past = Game(*self.setup)
        for column in self.moves[:n]:
            past.play(column)
        return past.board()

    def save(self):
        return ",".join(map(str, self.setup)) + ":" + ",".join(map(str, self.moves))


def load(text):
    """The saved game, or None."""
    m = SAVED.fullmatch(text)
    if not m:
        return None
    columns, rows, needed = (int(v) for v in m.group(1, 2, 3))
    players, moves = m.group(4, 5)
    if 0 in (columns, rows, needed) or len(set(players)) < len(players):
        return None
    game = Game(columns, rows, needed, players)
    for move in moves.split(",") if moves else []:
        if game.refusal(int(move)):
            return None
        game.play(int(move))
    return game


def scores(texts):
    games = filter(None, map(load, texts))
    return dict(Counter(g.winner for g in games if g.winner))


def simulate(commands):
    game = None
    results = []
    for name, *args in commands:
        if name == "new":
            game = Game(*args)
            results.append(None)
        elif name == "load":
            loaded = load(*args)
            game = loaded or game
            results.append(loaded is not None)
        elif name == "scores":
            results.append(scores(*args))
        else:
            results.append(getattr(game, name)(*args))
    return results
