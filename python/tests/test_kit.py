"""Checks for the take-home kit. Run from this folder's parent: python3 -m unittest discover -s tests"""

import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.dont_write_bytecode = True

import oracle  # noqa: E402
import run_game  # noqa: E402
from labkit import ristretto255 as group  # noqa: E402

FIXTURE = json.loads((ROOT / "fixtures" / "dictionary-attack.json").read_text(encoding="utf-8"))
PLAN = oracle.Plan(
    "small-range",
    ["555-0101", "555-0117", "555-0123", "555-0130", "555-0141", "555-0149"],
    ["555-0100", "555-0117", "555-0120", "555-0136", "555-0149"],
)


def solution(exercise):
    return run_game.load_program(ROOT / "solutions" / f"{exercise.replace('-', '_')}.py")


def play(program_text_or_start, game):
    """Play one game with a program, through the same oracle that run_game.py gives it."""
    start = program_text_or_start
    if isinstance(start, str):
        namespace = {}
        exec(compile(start, "<test>", "exec"), namespace)
        start = lambda: namespace["recover"]  # noqa: E731
    view, errors = run_game.open_oracle(game)
    answer = start()(view)
    if errors:
        raise errors[0]
    return game.finish(run_game.as_sent(answer))


CONTROL = (ROOT / "solutions" / "small_range.py").read_text(encoding="utf-8").replace(
    'numbers = [f"555-{n:04d}" for n in range(first, last + 1)]', 'numbers = info["contacts"]'
)


class GroupTests(unittest.TestCase):
    def test_published_vectors_are_reproduced(self):
        base = group.decode(bytes.fromhex(FIXTURE["rfc9496_multiples"][1]))
        for k, encoding in enumerate(FIXTURE["rfc9496_multiples"]):
            self.assertEqual(group.encode(group.multiply(k, base)).hex(), encoding, k)
            self.assertEqual(group.encode(group.decode(bytes.fromhex(encoding))).hex(), encoding)
        for encoding in FIXTURE["rfc9496_invalid"]:
            self.assertIsNone(group.decode(bytes.fromhex(encoding)), encoding)
        for pair in FIXTURE["rfc9496_derivation"]:
            self.assertEqual(group.encode(group.from_uniform_bytes(bytes.fromhex(pair["input"]))).hex(), pair["output"])
        for vector in FIXTURE["rfc9380_k3"]:
            out = group.expand_message_xmd(vector["msg"].encode(), FIXTURE["rfc9380_k3_dst"].encode(), vector["len_in_bytes"])
            self.assertEqual(out.hex(), vector["uniform_bytes"])
        self.assertEqual(group.L, int(FIXTURE["group_order"]))

    def test_libsodium_game_values_are_reproduced(self):
        self.assertEqual(oracle.DST.decode(), FIXTURE["dst"])
        for number, point in FIXTURE["hash_to_group"].items():
            self.assertEqual(oracle.hash_to_point(number).hex(), point, number)
        p = FIXTURE["protocol"]
        alpha, beta = int(p["alpha"], 16), int(p["beta"], 16)

        def times(k, encodings):
            return [group.encode(group.multiply(k, group.decode(bytes.fromhex(e)))).hex() for e in encodings]

        self.assertEqual(times(alpha, [oracle.hash_to_point(a).hex() for a in p["alice"]]), p["X"])
        self.assertEqual(times(beta, p["X"]), p["Y"])
        self.assertEqual(times(beta, [oracle.hash_to_point(b).hex() for b in p["bob"]]), p["Z"])
        self.assertEqual(times(alpha, p["Z"]), p["W"])
        self.assertFalse(oracle.is_valid_point(bytes(32)))

    def test_texts_are_hashed_and_counted_as_on_the_page(self):
        # The page counts UTF-16 code units and encodes with TextEncoder (a lone surrogate becomes U+FFFD).
        game = oracle.Game("small-range", PLAN)
        items = FIXTURE["text_encoding"]["items"]
        for item in items:
            self.assertEqual(oracle.hash_to_point(item["text"]).hex(), item["point"])
            self.assertEqual(len(item["text"].encode("utf-16-le", "surrogatepass")) // 2, item["length"])
        self.assertEqual([p.hex() for p in game.hash_to_group([item["text"] for item in items])], [item["point"] for item in items])
        # Two lone surrogates in Python arrive on the page as one emoji.
        self.assertEqual(oracle.hash_to_point("\ud83d\ude00"), oracle.hash_to_point("\U0001F600"))
        self.assertEqual(len(game.hash_to_group(["\U0001F600" * 32])), 1)
        with self.assertRaisesRegex(TypeError, "item 0 must be text with 1 to 64 characters"):
            game.hash_to_group(["\U0001F600" * 33])


class GameTests(unittest.TestCase):
    def test_info_discloses_the_range_the_address_book_and_the_limits(self):
        facts = oracle.Game("small-range", PLAN).info()
        self.assertEqual(facts, {"first": "555-0100", "last": "555-0149", "contacts": PLAN.contacts, "request_limit": 20, "budget": 50})
        large = oracle.Game("large-range", PLAN._replace(exercise="large-range")).info()
        self.assertEqual((large["first"], large["last"]), ("555-0100", "555-0599"))
        self.assertEqual((oracle.SERVER_USERS, oracle.CONTACTS, oracle.SHARED_CONTACTS, oracle.REQUEST_LIMIT, oracle.BUDGET), (6, 5, 2, 20, 50))
        self.assertEqual((oracle.BATCH_LIMIT, oracle.HELPER_CALLS, oracle.TEXT_LIMIT), (50, 32, 64))

    def test_every_game_draws_a_new_list_and_address_book(self):
        plans = [oracle.random_plan("small-range") for _ in range(4)]
        self.assertEqual(len({tuple(p.users) for p in plans}), 4)
        self.assertGreater(len({tuple(p.contacts) for p in plans}), 1)
        # The other numbers of the address book are drawn too, not taken from the start of the range.
        others = lambda p: [n for n in p.contacts if n not in p.users]  # noqa: E731
        lowest = lambda p: [n for n in oracle.range_of(p.exercise) if n not in p.users][:3]  # noqa: E731
        self.assertTrue(any(others(p) != lowest(p) for p in plans))
        for plan in plans + [oracle.random_plan("large-range")]:
            numbers = oracle.range_of(plan.exercise)
            self.assertEqual(len(set(plan.users)), 6)
            self.assertTrue(set(plan.users) <= set(numbers))
            self.assertEqual(len(set(plan.contacts)), 5)
            self.assertEqual(len(set(plan.contacts) & set(plan.users)), 2)
            self.assertEqual(plan.users, sorted(plan.users))
        game = oracle.Game("small-range", PLAN)
        x = game.hash_to_group(["555-0117"])
        self.assertNotEqual(game.bob_round2(x)["Y"], game.bob_round2(x)["Y"])
        self.assertNotEqual(game.random_scalar(), game.random_scalar())
        # Z is Bob's list in a new order in every run: three runs keep the sorted order with probability 1/720**3.
        listed = game.hash_to_group(PLAN.users)
        orders = []
        for _ in range(3):
            reply = game.bob_round2(listed)
            self.assertEqual(set(reply["Z"]), set(reply["Y"]))
            orders.append([reply["Y"].index(z) for z in reply["Z"]])
        self.assertTrue(any(order != list(range(6)) for order in orders))

    def test_the_solution_wins_and_the_address_book_alone_never_does(self):
        start = solution("small-range")
        for _ in range(2):
            self.assertEqual(play(start, oracle.create_game("small-range")).title, "Bob's whole list recovered")
            lost = play(CONTROL, oracle.create_game("small-range"))
            self.assertEqual((lost.won, lost.title), (False, "Some numbers are missing"))
        self.assertNotEqual(CONTROL, (ROOT / "solutions" / "small_range.py").read_text(encoding="utf-8"))

    def test_the_large_range_cannot_be_won_with_the_same_budget(self):
        plan = oracle.Plan("large-range", ["555-0120", "555-0200", "555-0310", "555-0420", "555-0555", "555-0599"], PLAN.contacts)
        result = play(solution("large-range"), oracle.Game("large-range", plan))
        self.assertEqual((result.won, result.title), (False, "Some numbers are missing"))
        self.assertIn("You found 1 of the 6 numbers", result.detail)
        self.assertIn("can test at most 10% of them", result.detail)

    def test_each_part_of_the_rule_on_its_own(self):
        users = PLAN.users
        self.assertEqual(oracle.evaluate(list(reversed(users)), users)[:3], (True, True, True))
        self.assertEqual(oracle.evaluate(users[1:], users)[:3], (True, False, False))
        self.assertEqual(oracle.evaluate(users + ["555-0100"], users)[:3], (False, True, False))
        self.assertEqual(oracle.evaluate(["555-0100"] + users[1:], users)[:3], (False, False, False))

    def test_the_explanations_match_the_page(self):
        def explain(answer, points=50, runs=3):
            result = oracle.explain(oracle.evaluate(answer, PLAN.users), PLAN, points, runs)
            return f"{result.title}: {result.detail}"

        self.assertEqual(explain(PLAN.users), "Bob's whole list recovered: You named all 6 numbers on Bob's list and no other number. Your program sent 50 points to Bob in 3 runs of the protocol. An honest Alice with this address book learns only 2 of them.")
        self.assertEqual(explain(["555-0100", "555-0101"], 1, 1), "Some numbers are not on Bob's list: Not on Bob's list: 555-0100. Bob's list was: 555-0101, 555-0117, 555-0123, 555-0130, 555-0141, 555-0149. Your program sent 1 point to Bob in 1 run of the protocol.")
        self.assertEqual(explain(["555-0117", "555-0149"], 5, 1), "Some numbers are missing: You found 2 of the 6 numbers on Bob's list. Missing: 555-0101, 555-0123, 555-0130, 555-0141. Your program sent 5 points to Bob in 1 run of the protocol. This range has 50 numbers, and the budget of 50 points can test all of them.")

    def test_wrong_answers_are_refused(self):
        game = oracle.Game("small-range", PLAN)
        cases = (
            ("555-0101", "You returned one text"),
            ({"numbers": []}, "must return a list of numbers as text"),
            ([b"555-0101"], "is bytes"),
            (["555-0101", 101], "Item 1 of your list is not text"),
            (["5550101"], "is not a number of the form 555-0123"),
            (["555-0150"], "outside this game's range, 555-0100 to 555-0149"),
            (["555-0101", "555-0101"], "555-0101 appears twice"),
        )
        for answer, says in cases:
            with self.assertRaisesRegex(Exception, says.replace("(", r"\(").replace(")", r"\)")):
                game.finish(answer)
        self.assertEqual(oracle.read_answer(("555-0150",), "large-range"), ["555-0150"])

    def test_wrong_arguments_and_too_many_items_end_the_game(self):
        point = oracle.hash_to_point("555-0101")
        scalar = (7).to_bytes(32, "big")
        cases = (
            ("info", ("contacts",), "nothing between the parentheses"),
            ("random_scalar", (7,), "nothing between the parentheses"),
            ("hash_to_group", ("555-0100",), "takes one list of texts"),
            ("hash_to_group", ([],), "1 to 50 texts in one call, but you sent 0"),
            ("hash_to_group", (oracle.range_of("large-range")[:51],), "but you sent 51"),
            ("hash_to_group", (["555-0100", 555],), "item 1 must be text"),
            ("hash_to_group", (["x" * 65],), "item 0 must be text with 1 to 64 characters"),
            ("hash_to_group", (["555-0100", ""],), "item 1 must be text with 1 to 64 characters"),
            ("multiply", (scalar,), "takes a scalar and then a list of points"),
            ("multiply", (scalar[1:], [point]), "the scalar must be 32 bytes"),
            ("multiply", (bytes(32), [point]), "from 1 to l - 1"),
            ("multiply", (group.L.to_bytes(32, "big"), [point]), "from 1 to l - 1"),
            ("multiply", (scalar, point), "takes a list of points"),
            ("multiply", (scalar, [point] * 51), "1 to 50 points in one call, but you sent 51"),
            ("multiply", (scalar, [point, bytes(32)]), "point 1 is not a valid ristretto255 point"),
            ("multiply", (scalar, [point[1:]]), "point 0 must be 32 bytes"),
            ("bob_round2", (point,), "takes a list of points"),
            ("bob_round2", ([],), "1 to 20 points in one call, but you sent 0"),
            ("bob_round2", ([point] * 21,), "1 to 20 points in one call, but you sent 21"),
            ("bob_round2", (["555-0100"],), "point 0 must be 32 bytes"),
            ("bob_round2", ([point, bytes(32)],), "element 1 is not a valid ristretto255 group point"),
        )
        for name, arguments, says in cases:
            view, errors = run_game.open_oracle(oracle.Game("small-range", PLAN))
            with self.assertRaisesRegex(Exception, says):
                getattr(view, name)(*arguments)
            with self.assertRaisesRegex(Exception, says):  # the first broken rule ends the game
                view.info()
            self.assertEqual(len(errors), 1)
        # Several arguments arrive as one list, as on the page.
        self.assertEqual(len(oracle.Game("small-range", PLAN).hash_to_group("555-0100", "555-0101")), 2)
        self.assertEqual(len(oracle.Game("small-range", PLAN).multiply([scalar, [point]])), 1)

    def test_the_budget_and_the_helper_limit(self):
        point = oracle.hash_to_point("555-0101")
        game = oracle.Game("small-range", PLAN)
        game.bob_round2([point] * 20)
        game.bob_round2([point] * 20)
        with self.assertRaisesRegex(RuntimeError, "allows 50 queries in total.*brings your total to 51"):
            game.bob_round2([point] * 11)
        exact = oracle.Game("small-range", PLAN)
        for size in (20, 20, 10):
            exact.bob_round2([point] * size)
        helpers = oracle.Game("small-range", PLAN)
        for _ in range(oracle.HELPER_CALLS):
            helpers.info()
        with self.assertRaisesRegex(RuntimeError, "at most 32 calls to its public helper oracles"):
            helpers.random_scalar()
        self.assertEqual(sorted(n for n in dir(oracle.Game("small-range", PLAN)) if not n.startswith("_")),
                         ["bob_round2", "finish", "hash_to_group", "info", "multiply", "random_scalar"])


class ProgramTests(unittest.TestCase):
    def test_the_command_line_picks_the_exercise_and_counts(self):
        for folder, name, line in (
            ("solutions", "small_range.py", "small-range: 1/1 wins"),
            ("starters", "small_range.py", "small-range: 0/1 wins"),
            ("starters", "large_range.py", "large-range: 0/1 wins"),
        ):
            command = [sys.executable, "-B", str(ROOT / "run_game.py"), str(ROOT / folder / name), "--trials", "1"]
            done = subprocess.run(command, capture_output=True, text=True, check=True, cwd=ROOT)
            self.assertIn(line, done.stdout)


if __name__ == "__main__":
    unittest.main()
