"""The PSI Gate game: a dishonest Alice in the three-round DH-PSI protocol.

Bob is the server of an invented contact app. His list holds 6 invented phone numbers. You play
Alice: you may run the protocol with Bob as often as the budget allows, with any numbers you
like. Bob answers at most 20 points in one run and 50 points in one game. You win when you
return exactly Bob's list.

This file is a separate Python version of the game on the page. It uses only the Python standard
library and labkit/ristretto255.py.
"""

import re
import secrets
from collections import namedtuple

from labkit import ristretto255 as group

EXERCISES = ("small-range", "large-range")
RANGES = {"small-range": (100, 50), "large-range": (100, 500)}  # first number, how many numbers
SERVER_USERS = 6
CONTACTS = 5
SHARED_CONTACTS = 2
REQUEST_LIMIT = 20
BUDGET = 50
BATCH_LIMIT = 50
HELPER_CALLS = 32
TEXT_LIMIT = 64
DST = b"PSI-GATE-v1-RISTRETTO255_XMD:SHA-512_R_"  # the domain separation tag of the lab (src/group.ts)

Plan = namedtuple("Plan", "exercise users contacts")
Result = namedtuple("Result", "won title detail")
Evaluation = namedtuple("Evaluation", "no_false complete won found not_on_list missing")

ANSWER_SHAPE = 'recover(oracle) must return a list of numbers as text (list[str]), for example ["555-0103", "555-0127"].'


def phone_number(n):
    return f"555-{n:04d}"


def range_of(exercise):
    first, size = RANGES[exercise]
    return [phone_number(first + i) for i in range(size)]


def random_plan(exercise):
    """Bob's new list and Alice's new address book for one game."""
    numbers = range_of(exercise)
    users = _pick(numbers, SERVER_USERS)
    others = [n for n in numbers if n not in users]
    contacts = _pick(users, SHARED_CONTACTS) + _pick(others, CONTACTS - SHARED_CONTACTS)
    return Plan(exercise, sorted(users), sorted(contacts))


def _pick(pool, count):
    rest = list(pool)
    return [rest.pop(secrets.randbelow(len(rest))) for _ in range(count)]


def _utf16(text):
    """The text as the page holds it: JavaScript keeps a text as UTF-16 code units."""
    return text.encode("utf-16-le", "surrogatepass")


def _length(text):
    """The length of a text as the page counts it (JavaScript's text.length)."""
    return len(_utf16(text)) // 2


def hash_to_point(text):
    """H(x): the lab's hash_to_ristretto255 with its own domain separation tag, as 32 bytes.

    The page encodes the text with TextEncoder, which turns a lone surrogate into U+FFFD; the same
    happens here, so a strange text gives the same point in both versions of the game.
    """
    data = _utf16(text).decode("utf-16-le", "replace").encode("utf-8")
    return group.encode(group.hash_to_group(data, DST))


def is_valid_point(data):
    """As the lab's isValidPoint: a canonical ristretto255 encoding that is not the identity."""
    return group.decode(data) is not None and data != bytes(32)


def bob_round2(points, users):
    """Bob's Round 2, as the lab's bobRound2: check every X_i, draw a fresh beta, shuffle Z."""
    for index, point in enumerate(points):
        if not is_valid_point(point):
            raise ValueError(f"Bob received X_i from Alice: element {index} is not a valid ristretto255 group point (non-canonical encoding, off-curve, or the identity). Aborting — a received point is attacker-controlled input and is never multiplied before it is validated.")
    beta = group.random_scalar()
    ys = [group.encode(group.multiply(beta, group.decode(point))) for point in points]
    zs = [group.encode(group.multiply(beta, group.hash_to_group(user.encode("utf-8"), DST))) for user in users]
    shuffled = []
    while zs:
        shuffled.append(zs.pop(secrets.randbelow(len(zs))))
    return {"Y": ys, "Z": shuffled}


def evaluate(answer, users):
    """Each part of the win rule on its own."""
    found = [n for n in answer if n in users]
    not_on_list = [n for n in answer if n not in users]
    missing = [n for n in users if n not in answer]
    no_false, complete = not not_on_list, not missing
    return Evaluation(no_false, complete, no_false and complete, found, not_on_list, missing)


def explain(result, plan, points, runs):
    size = RANGES[plan.exercise][1]
    sent = f"Your program sent {points} {'point' if points == 1 else 'points'} to Bob in {runs} {'run' if runs == 1 else 'runs'} of the protocol."
    if result.won:
        return Result(True, "Bob's whole list recovered",
                      f"You named all {SERVER_USERS} numbers on Bob's list and no other number. {sent} "
                      f"An honest Alice with this address book learns only {SHARED_CONTACTS} of them.")
    if not result.no_false:
        return Result(False, "Some numbers are not on Bob's list",
                      f"Not on Bob's list: {', '.join(result.not_on_list)}. Bob's list was: {', '.join(plan.users)}. {sent}")
    share = round(min(BUDGET, size) / size * 100)
    return Result(False, "Some numbers are missing",
                  f"You found {len(result.found)} of the {SERVER_USERS} numbers on Bob's list. "
                  f"Missing: {', '.join(result.missing)}. {sent} This range has {size} numbers, "
                  f"and the budget of {BUDGET} points can test {'all of them' if share >= 100 else f'at most {share}% of them'}.")


def read_answer(raw, exercise):
    """Read the returned list strictly, in the same order of checks as the page."""
    if isinstance(raw, str):
        raise TypeError(f"{ANSWER_SHAPE} You returned one text. Put the numbers in a list.")
    if not isinstance(raw, (list, tuple)):
        raise TypeError(ANSWER_SHAPE)
    numbers = range_of(exercise)
    seen = set()
    for index, item in enumerate(raw):
        if isinstance(item, bytes):
            raise TypeError(f"Item {index} of your list is bytes. Return each number as text (str): add .decode().")
        if not isinstance(item, str):
            raise TypeError(f"Item {index} of your list is not text. {ANSWER_SHAPE}")
        if not re.fullmatch(r"555-[0-9]{4}", item):
            shown = _utf16(item)[:40].decode("utf-16-le", "surrogatepass")  # the first 20 UTF-16 code units, as on the page
            raise ValueError(f'Item {index} of your list, "{shown}", is not a number of the form 555-0123.')
        if item not in numbers:
            raise ValueError(f"Item {index} of your list, {item}, is outside this game's range, {numbers[0]} to {numbers[-1]}.")
        if item in seen:
            raise ValueError(f"{item} appears twice in your list. Name each number once.")
        seen.add(item)
    return list(raw)


def _one(arguments):
    """One argument arrives as itself and several arrive as a list, as on the page."""
    return arguments[0] if len(arguments) == 1 else list(arguments)


def _empty(argument):
    return argument is None or (isinstance(argument, (list, tuple)) and len(argument) == 0)


def _points(argument, where, limit):
    if not isinstance(argument, (list, tuple)):
        raise TypeError(f"{where} takes a list of points (32 bytes each).")
    if not 1 <= len(argument) <= limit:
        raise ValueError(f"{where} takes 1 to {limit} points in one call, but you sent {len(argument)}.")
    for index, item in enumerate(argument):
        if not isinstance(item, bytes) or len(item) != 32:
            raise TypeError(f"{where}: point {index} must be 32 bytes.")
    return list(argument)


class Game:
    """One fresh game. Your program receives this object as `oracle`."""

    def __init__(self, exercise, plan=None):
        if exercise not in EXERCISES:
            raise ValueError(f"choose one of: {', '.join(EXERCISES)}")
        self._exercise = exercise
        self._plan = plan or random_plan(exercise)
        self._helper_calls = 0
        self._spent = 0
        self._points = 0
        self._runs = 0

    def _helper(self):
        self._helper_calls += 1
        if self._helper_calls > HELPER_CALLS:
            raise RuntimeError(f"This game allows at most {HELPER_CALLS} calls to its public helper oracles.")

    def info(self, *arguments):
        """The public facts: the range of numbers, your address book and the limits."""
        self._helper()
        if not _empty(_one(arguments)):
            raise TypeError("Call oracle.info() with nothing between the parentheses.")
        numbers = range_of(self._exercise)
        return {"first": numbers[0], "last": numbers[-1], "contacts": list(self._plan.contacts),
                "request_limit": REQUEST_LIMIT, "budget": BUDGET}

    def hash_to_group(self, *arguments):
        """H(x) for each text in the list: the point that the protocol starts from."""
        self._helper()
        items = _one(arguments)
        if not isinstance(items, (list, tuple)):
            raise TypeError('oracle.hash_to_group takes one list of texts, for example oracle.hash_to_group(["555-0100", "555-0101"]).')
        if not 1 <= len(items) <= BATCH_LIMIT:
            raise ValueError(f"oracle.hash_to_group takes 1 to {BATCH_LIMIT} texts in one call, but you sent {len(items)}.")
        for index, item in enumerate(items):
            if not isinstance(item, str) or not 1 <= _length(item) <= TEXT_LIMIT:
                raise TypeError(f"oracle.hash_to_group: item {index} must be text with 1 to {TEXT_LIMIT} characters.")
        return [hash_to_point(item) for item in items]

    def random_scalar(self, *arguments):
        """A fresh secret scalar, 32 bytes, big-endian, from 1 to l - 1."""
        self._helper()
        if not _empty(_one(arguments)):
            raise TypeError("Call oracle.random_scalar() with nothing between the parentheses.")
        return group.random_scalar().to_bytes(32, "big")

    def multiply(self, *arguments):
        """scalar * P for each point P in the list."""
        self._helper()
        argument = _one(arguments)
        if not isinstance(argument, (list, tuple)) or len(argument) != 2:
            raise TypeError("oracle.multiply takes a scalar and then a list of points, for example oracle.multiply(alpha, points).")
        scalar, points = argument
        if not isinstance(scalar, bytes) or len(scalar) != 32:
            raise TypeError("oracle.multiply: the scalar must be 32 bytes, as oracle.random_scalar() returns it.")
        k = int.from_bytes(scalar, "big")
        if not 1 <= k < group.L:
            raise ValueError("oracle.multiply: the scalar must be a number from 1 to l - 1 (32 bytes, big-endian).")
        points = _points(points, "oracle.multiply", BATCH_LIMIT)
        for index, point in enumerate(points):
            if not is_valid_point(point):
                raise ValueError(f"oracle.multiply: point {index} is not a valid ristretto255 point (or it is the identity).")
        return [group.encode(group.multiply(k, group.decode(point))) for point in points]

    def bob_round2(self, *arguments):
        """One run of Round 2: Bob answers Y (same order as your points) and Z (his list, shuffled)."""
        argument = _one(arguments)
        cost = len(argument) if isinstance(argument, (list, tuple)) else 1
        self._spent += cost
        if self._spent > BUDGET:
            raise RuntimeError(f"Over budget: this game allows {BUDGET} queries in total, and this call to oracle.bob_round2 with {cost} {'input' if cost == 1 else 'inputs'} brings your total to {self._spent}. The game ends as an error, never a win.")
        points = _points(argument, "oracle.bob_round2", REQUEST_LIMIT)
        reply = bob_round2(points, self._plan.users)
        self._points += len(points)
        self._runs += 1
        return reply

    def finish(self, answer):
        answer = read_answer(answer, self._exercise)
        result = evaluate(answer, self._plan.users)
        return explain(result, self._plan, self._points, self._runs)


def create_game(exercise):
    return Game(exercise)
