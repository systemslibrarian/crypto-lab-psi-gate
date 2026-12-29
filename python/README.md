# PSI Gate Python kit

This kit plays the same games as the
[Challenge on the page](https://systemslibrarian.github.io/crypto-lab-psi-gate/#challenge),
on your own computer. You need Python 3.10 or newer. There is nothing to install.

## Start here

1. Open `starters/small_range.py` and read it. It runs Rounds 1 and 2 of the protocol with your
   own address book and prints what came back.
2. Run it. It returns an empty list, so it wins no games yet.

   ```sh
   python3 run_game.py starters/small_range.py
   ```

3. Change the program until it wins. Then run the same program in the second exercise and compare:

   ```sh
   python3 run_game.py starters/small_range.py --exercise large-range
   ```

On Windows, type `py` instead of `python3`.

## The game

Bob is the server of an invented contact app. His list holds 6 invented phone numbers. Every number
in a game has the form `555-0123`. You play Alice in the lab's three-round DH-PSI protocol on
ristretto255:

- Round 1: you send `X_i = alpha * H(a_i)` for the numbers `a_i` of your set.
- Round 2: Bob answers `Y_i = beta * X_i` in the same order, and `Z_j = beta * H(b_j)` for his own
  list in a shuffled order. Bob draws a new secret `beta` in every run.
- Round 3: you compute `W_j = alpha * Z_j`. A number `a_i` is on Bob's list exactly when `Y_i` is
  one of the `W_j`.

Bob never sees which numbers you blinded. He sees only points.

| File | Range of numbers | Numbers in the range |
| --- | --- | --- |
| `small_range.py` | 555-0100 to 555-0149 | 50 |
| `large_range.py` | 555-0100 to 555-0599 | 500 |

In both exercises your address book holds 5 numbers, and 2 of them are on Bob's list. Every game
makes a new list for Bob and a new address book.

## What your program receives

Your program defines `def recover(oracle) -> list[str]:`. The `oracle` has these methods:

| Method | What it returns |
| --- | --- |
| `oracle.info()` | a dictionary with `"first"` and `"last"` (the range), `"contacts"` (your address book), `"request_limit"` (20) and `"budget"` (50) |
| `oracle.hash_to_group(texts)` | the point `H(x)` of each text in the list, 32 bytes each |
| `oracle.random_scalar()` | a new secret `alpha`: 32 bytes, big-endian, from 1 to l - 1 |
| `oracle.multiply(alpha, points)` | `alpha * P` for each point `P` in the list |
| `oracle.bob_round2(points)` | one run of Round 2: `{"Y": [...], "Z": [...]}` |

The limits of one game:

- Bob answers at most 20 points in one call of `bob_round2` and 50 points in one game.
- `info`, `hash_to_group`, `random_scalar` and `multiply` are free, up to 32 calls in one game and
  50 items in one call. A text for `hash_to_group` has 1 to 64 characters.
- A scalar is 32 bytes and a number from 1 to l - 1, where l is the order of the group. A point is 32
  bytes and must be a valid ristretto255 point that is not the identity.

## How to win

Return a list of numbers as text, for example `["555-0103", "555-0127"]`. Name each number once;
the order does not matter. You win a game when your list holds every number on Bob's list and no
other number. A number outside the game's range, a number named twice, bytes instead of text, a
broken limit or an exception ends the game as an error. It is never counted as a win. The first
broken rule ends the game, even when your program catches the error.

`run_game.py` prints what happened in each game, then your success rate with a 95% interval.
Add `--trials 20` to play more games.

As on the page, your program runs in its own Python process and gets only the methods of the oracle.
The secret values stay in the other process. Your program may use 4 seconds for each game. An error, a
broken rule or more time than that ends the whole run, and the stopped game is not a win and not a loss.

Predictions: with the whole range of 50 numbers in your set, every game is won. In the large range,
50 points test only 10% of the 500 numbers, so you find 0.6 of Bob's 6 numbers in one game on
average, and all 6 in about 1 game of 1.3 million.

## What is in the kit

- `starters/`: programs for you to finish.
- `solutions/`: one worked answer for each exercise. Try it yourself first.
- `oracle.py`: Bob, the limits and the rules of the game.
- `run_game.py`: plays the games and counts the wins.
- `labkit/separate_process.py`: runs your program in its own process.
- `labkit/`: ristretto255 written from RFC 9496 and RFC 9380, and small helper functions. You do not
  need to read it.
- `tests/` and `fixtures/`: checks for the kit itself. Run them with
  `python3 -m unittest discover -s tests`.

The ristretto255 code here is slow and is only for this classroom game. The contact app and its
numbers are invented. A real contact-discovery service needs limits for each user, and those limits
help only when the range of possible numbers is much larger than the limits.

On the page, your Python runs inside the browser. Before this Challenge, the page's security policy
(the rules for what the browser may run there) was stricter: it ran only the page's own script files
and two small scripts that it listed in advance. Now it also runs WebAssembly and scripts that the page
makes while it runs, so that your Python can run there. A script written inside the page still runs
only if the policy lists it. It still forbids requests to any other site, and it still forbids eval (running a text as JavaScript
code).
