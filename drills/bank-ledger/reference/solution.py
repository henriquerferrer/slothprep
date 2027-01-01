from dataclasses import dataclass, field
from heapq import heappop, heappush


@dataclass
class Account:
    balance: int = 0
    sent: int = 0


@dataclass
class Bank:
    accounts: dict = field(default_factory=dict)
    waiting: dict = field(default_factory=dict)  # payment id -> [account, amount]
    queue: list = field(default_factory=list)  # (due, number)
    count: int = 0

    def create(self, name):
        if name in self.accounts:
            return False
        self.accounts[name] = Account()
        return True

    def deposit(self, name, amount):
        if name not in self.accounts:
            return None
        self.accounts[name].balance += amount
        return self.accounts[name].balance

    def send(self, name, amount):
        account = self.accounts[name]
        if account.balance < amount:
            return False
        account.balance -= amount
        account.sent += amount
        return True

    def transfer(self, source, target, amount):
        if source == target or not {source, target} <= self.accounts.keys():
            return None
        if not self.send(source, amount):
            return None
        self.accounts[target].balance += amount
        return self.accounts[source].balance

    def balance(self, name):
        return self.accounts[name].balance if name in self.accounts else None

    def top_spenders(self, n):
        ranked = sorted(self.accounts.items(), key=lambda a: (-a[1].sent, a[0]))
        return [f"{name}({a.sent})" for name, a in ranked[:n]]

    def advance(self, time):
        while self.queue and self.queue[0][0] <= time:
            _, number = heappop(self.queue)
            payment = self.waiting.pop(f"payment{number}", None)
            if payment:
                self.send(*payment)

    def schedule(self, time, name, amount, delay):
        self.advance(time)
        if name not in self.accounts:
            return None
        self.count += 1
        self.waiting[f"payment{self.count}"] = [name, amount]
        heappush(self.queue, (time + delay, self.count))
        return f"payment{self.count}"

    def cancel(self, time, name, payment):
        self.advance(time)
        if self.waiting.get(payment, [None])[0] != name:
            return False
        del self.waiting[payment]
        return True

    def merge(self, keep, gone):
        if keep == gone or not {keep, gone} <= self.accounts.keys():
            return False
        old = self.accounts.pop(gone)
        self.accounts[keep].balance += old.balance
        self.accounts[keep].sent += old.sent
        for payment in self.waiting.values():
            if payment[0] == gone:
                payment[0] = keep
        return True


def simulate(commands):
    bank = Bank()
    return [getattr(bank, name)(*args) for name, *args in commands]
