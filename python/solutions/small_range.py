def recover(oracle) -> list[str]:
    info = oracle.info()
    first = int(info["first"][4:])
    last = int(info["last"][4:])
    # Every number that a user of the app can have. The range is small, so you can list it.
    numbers = [f"555-{n:04d}" for n in range(first, last + 1)]
    # Bob answers 50 points in one game: here that is the whole range.
    numbers = numbers[: info["budget"]]

    found = []
    for start in range(0, len(numbers), info["request_limit"]):
        chunk = numbers[start : start + info["request_limit"]]
        # Round 1: behave exactly like an honest Alice, but with numbers that you do not own.
        alpha = oracle.random_scalar()
        xs = oracle.multiply(alpha, oracle.hash_to_group(chunk))
        # Round 2: Bob cannot tell these points from a real address book.
        reply = oracle.bob_round2(xs)
        # Round 3: W_j = alpha * Z_j. Bob chose a new beta for this run,
        # so compare Y and W only inside the same run.
        ws = set(oracle.multiply(alpha, reply["Z"]))
        found += [number for number, y in zip(chunk, reply["Y"]) if y in ws]
    return found
