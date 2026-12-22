def recover(oracle) -> list[str]:
    info = oracle.info()
    print("Numbers run from", info["first"], "to", info["last"])
    print("Your address book:", info["contacts"])

    # Round 1, as an honest Alice: blind the numbers in your own address book.
    alpha = oracle.random_scalar()
    points = oracle.hash_to_group(info["contacts"])   # H(a_i)
    xs = oracle.multiply(alpha, points)               # X_i = alpha * H(a_i)

    # Round 2: Bob answers. reply["Y"][i] is beta * xs[i], in the same order.
    # reply["Z"] is Bob's own list, beta * H(b_j), shuffled.
    reply = oracle.bob_round2(xs)
    print(len(reply["Y"]), "values Y and", len(reply["Z"]), "values Z")

    # TODO: compute W_j = alpha * Z_j, and find every number on Bob's list, not only the
    # numbers in your address book. Return them as a list of text, for example ["555-0103", "555-0127"].
    return []
