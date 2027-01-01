def case(name, commands, **extra):
    return {"name": name, "commands": commands, **extra}


def people(*names, each=100):
    return [c for n in names for c in (["create", n], ["deposit", n, each])]


busy = people(*[f"u{i:03}" for i in range(200)], each=10_000) + [
    ["transfer", f"u{i % 200:03}", f"u{(i * 7 + 1) % 200:03}", i % 50 + 1] for i in range(3000)
]

LEVELS = [
    [
        case("open, pay in, transfer", [["create", "ana"], ["create", "ben"], ["create", "ana"], ["deposit", "ana", 100], ["transfer", "ana", "ben", 30], ["balance", "ben"], ["balance", "ana"]], sample=True),
        case("accounts that are not there", [["deposit", "x", 5], ["balance", "x"], ["create", "a"], ["transfer", "a", "x", 1], ["transfer", "x", "a", 1]]),
        case("not enough money changes nothing", people("a", "b") + [["transfer", "a", "b", 101], ["balance", "a"], ["balance", "b"], ["transfer", "a", "b", 100], ["balance", "a"]]),
        case("a transfer to yourself is refused", people("a") + [["transfer", "a", "a", 10], ["balance", "a"]]),
    ],
    [
        case("ranked by money sent", people("ana", "ben", "cal") + [["transfer", "ben", "ana", 50], ["transfer", "cal", "ana", 20], ["top_spenders", 2]], sample=True),
        case("ties are alphabetical", people("c", "a", "b") + [["transfer", "c", "a", 10], ["transfer", "b", "a", 10], ["top_spenders", 9]]),
        case("failed transfers do not count", people("a", "b") + [["transfer", "a", "b", 500], ["transfer", "a", "a", 5], ["top_spenders", 2]]),
        case("fewer accounts than asked", [["top_spenders", 3], ["create", "a"], ["top_spenders", 3]]),
        case("a busy bank", busy + [["top_spenders", 5]]),
    ],
    [
        case("a payment is made when due", people("ana") + [["schedule", 1, "ana", 40, 10], ["advance", 10], ["balance", "ana"], ["advance", 11], ["balance", "ana"], ["top_spenders", 1]], sample=True),
        case("cancelled in time, and too late", people("a") + [["schedule", 1, "a", 10, 5], ["cancel", 5, "a", "payment1"], ["cancel", 5, "a", "payment1"], ["schedule", 6, "a", 10, 4], ["cancel", 10, "a", "payment2"], ["balance", "a"]]),
        case("only the owner can cancel", people("a", "b") + [["schedule", 1, "a", 10, 5], ["cancel", 2, "b", "payment1"], ["cancel", 2, "a", "payment9"], ["advance", 6], ["balance", "a"]]),
        case("a payment it cannot cover is dropped", people("a") + [["schedule", 1, "a", 150, 2], ["schedule", 1, "a", 60, 3], ["advance", 9], ["balance", "a"], ["deposit", "a", 500], ["advance", 20], ["balance", "a"]]),
        case("due order, then scheduling order", people("a") + [["schedule", 1, "a", 70, 9], ["schedule", 2, "a", 60, 3], ["schedule", 2, "a", 50, 3], ["advance", 10], ["balance", "a"], ["top_spenders", 1]]),
        case("due payments go before the command", people("a") + [["schedule", 1, "a", 100, 4], ["schedule", 5, "a", 1, 1], ["balance", "a"], ["advance", 6], ["balance", "a"], ["schedule", 7, "nobody", 5, 1], ["schedule", 7, "a", 5, 1]]),
    ],
    [
        case("two accounts become one", people("ana", "ben") + [["transfer", "ben", "ana", 30], ["merge", "ana", "ben"], ["balance", "ana"], ["balance", "ben"], ["top_spenders", 5]], sample=True),
        case("merges that are refused", people("a") + [["merge", "a", "a"], ["merge", "a", "x"], ["merge", "x", "a"], ["balance", "a"]]),
        case("waiting payments move", people("a", "b") + [["schedule", 1, "b", 150, 5], ["merge", "a", "b"], ["cancel", 2, "b", "payment1"], ["advance", 6], ["balance", "a"]]),
        case("the new owner can cancel", people("a", "b") + [["schedule", 1, "b", 10, 5], ["merge", "a", "b"], ["cancel", 2, "a", "payment1"], ["advance", 9], ["balance", "a"]]),
        case("the name can be used again", people("a", "b") + [["schedule", 1, "b", 10, 5], ["merge", "a", "b"], ["create", "b"], ["deposit", "b", 7], ["advance", 9], ["balance", "b"], ["balance", "a"], ["top_spenders", 2]]),
        case("merged twice", people("a", "b", "c") + [["schedule", 1, "c", 250, 9], ["merge", "b", "c"], ["merge", "a", "b"], ["advance", 10], ["balance", "a"], ["top_spenders", 3]]),
    ],
]
