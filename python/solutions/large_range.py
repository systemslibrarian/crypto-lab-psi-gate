def recover(oracle) -> list[str]:
    info = oracle.info()
    first = int(info["first"][4:])
    last = int(info["last"][4:])
    # The same attack. This range has 500 numbers, but Bob still answers only 50 points
    # in one game, so the program can test only the first 50 numbers.
    numbers = [f"555-{n:04d}" for n in range(first, last + 1)]
    numbers = numbers[: info["budget"]]

    found = []
    for start in range(0, len(numbers), info["request_limit"]):
        chunk = numbers[start : start + info["request_limit"]]
        alpha = oracle.random_scalar()
        xs = oracle.multiply(alpha, oracle.hash_to_group(chunk))
        reply = oracle.bob_round2(xs)
        ws = set(oracle.multiply(alpha, reply["Z"]))
        found += [number for number, y in zip(chunk, reply["Y"]) if y in ws]
    # Each number on Bob's list is among the tested 10% with probability 1/10.
    # All 6 of them are there in about 1 game of 1.3 million.
    return found
