# crypto-lab-psi-gate

## What It Is

Browser-based Private Set Intersection (PSI) demo implementing the classic
Diffie-Hellman-based PSI protocol (Meadows 1986, Huberman-Franklin-Hogg 1999).
Two parties compute `A ∩ B` without revealing non-matching elements to each other.

Uses **ristretto255** via `@noble/curves` for DDH-hard group operations and
RFC 9380-compliant hash-to-curve. Demonstrates the three-round interactive protocol,
side-by-side comparison of what each party learns, and five executable attack scenarios
(set size inflation, dictionary enumeration, scalar reuse, malformed points, and a lying
OPRF publisher) with honest discussion of PSI's limitations. All cryptography runs
in-browser — no backends, no servers.

A **Challenge** tab lets students write the dictionary attack themselves in Python, inside the
page: as a dishonest Alice they learn the server's whole list of invented phone numbers, and then
measure how the same attack fails when the range of possible numbers is ten times larger than the
budget.

## When to Use It

- Understanding the cryptographic primitive behind Apple password monitoring and
  Google's Private Join and Compute — and the pure-cryptography alternative to the
  contact-discovery design that Signal published (SGX enclaves plus ORAM, not PSI)
- Teaching how two parties can compute a joint function without revealing inputs
  (the essence of secure two-party computation)
- Learning why the Decisional Diffie-Hellman (DDH) assumption matters for PSI
  correctness and privacy
- Evaluating PSI for contact discovery, password breach checking, ad attribution,
  or healthcare data sharing applications
- Do NOT use this for production PSI — this demo is semi-honest secure only and
  doesn't include authenticated inputs, query/batch limits, abuse controls, or set-size
  hiding. Select a reviewed protocol and maintained implementation for the required
  threat model; the open-source Private Join and Compute code also explicitly documents
  an honest-but-curious model and is not an officially supported Google product.

## Live Demo

**[systemslibrarian.github.io/crypto-lab-psi-gate](https://systemslibrarian.github.io/crypto-lab-psi-gate/)**

The page runs the full three-round DH-PSI protocol in the browser across six exhibits: a contact-discovery scenario contrasting naive hashing with PSI, a step-by-step protocol walkthrough (opening with a plain-language "blinding as a padlock" primer, then following each email as a stable colour-and-icon chip through H(x) → single-blind → double-blind until the two independently-blinded paths of a shared element visibly snap onto the same byte-identical point), a live simulator where you paste your own sets and see a side-by-side alignment grid of the double-blinded values matching row by row, five attack demos, a sourced deployments-and-applications tour, and a Cryptographer's Lab with profile-specific test vectors, a byte-level wire transcript, live benchmarks, and a simulator-based security argument. All cryptography runs client-side with no servers.

## What Can Go Wrong

- **Set sizes are revealed.** Both parties learn how many elements the other has.
  Hiding a set size takes a protocol built for that: size-hiding PSI keeps the
  client's set size secret (Ateniese, De Cristofaro and Tsudik,
  [ePrint 2010/220](https://eprint.iacr.org/2010/220)). The faster protocols named
  below are not that — [PaXoS](https://eprint.iacr.org/2020/193) buys security
  against malicious participants at close to semi-honest speed, and
  [CM20](https://eprint.iacr.org/2020/729) buys a better
  computation/communication balance; neither hides how large a set is.

- **Dictionary attacks work against small domains.** Alice receives the intersection
  in this construction, so malicious Alice can place an enumerable domain (phone
  numbers, PINs, short codes) in A and recover Bob's matching elements. An online
  service needs authenticated queries, strict batch and rate limits, and abuse
  monitoring. A bare OPRF-PSI protocol does not prevent the receiver from submitting
  the same dictionary.

- **Scalar reuse is catastrophic.** If Alice reuses α across sessions with Bob, Bob
  can link sessions and detect which elements changed. Fresh α per session is mandatory.

- **Semi-honest security only.** The protocol assumes both parties follow it honestly.
  An actively malicious party can deviate — reuse scalars intentionally, inflate or
  deflate its set, or lie about results. Malicious-security PSI requires additional
  ZK proofs. Received-point validation *is* implemented on every receive path, so a
  malformed or identity encoding aborts rather than corrupting the run; that closes
  one specific active attack, not the model.

- **Inherent information leakage.** Even a perfect PSI tells Alice which of her elements
  are in Bob's set. That fact alone may be sensitive depending on context.

## Real-World Evidence and Application Patterns

The DH-PSI protocol dates to Meadows 1986 and was analyzed by Huberman, Franklin, and
Hogg (1999). The following primary sources document deployed PSI systems or published
neighboring private-matching systems; they do not all implement this demo's protocol:

- **Apple Password Monitoring** — Apple documents a form of cryptographic PSI for
  comparing saved credentials with breached-password data
  ([Apple Platform Security](https://support.apple.com/guide/security/password-monitoring-sec78e79fc3b/web)).
- **Google Password Checkup** — Google documented PSI with blinding against an encrypted
  database of more than four billion unsafe credentials at launch
  ([Google Security Blog](https://security.googleblog.com/2019/06/helping-organizations-do-more-without-collecting-more-data.html)).
- **Google Private Join and Compute** — an open-source, honest-but-curious PSI variant
  that reveals intersection cardinality and a sum over matching records, not the
  matching identifiers
  ([project documentation](https://github.com/google/private-join-and-compute)).
- **Meta Private Lift** — a published neighboring MPC design using private matching,
  secure two-party aggregation, and distributed differential privacy. Its public FBPCS
  repository is archived, so it is historical evidence rather than a current library
  recommendation
  ([design](https://github.com/facebookresearch/fbpcs/blob/main/docs/PrivateRCT.md)).
- **Healthcare record matching** — a legitimate PSI application pattern, but this demo
  does not claim a specific hospital or billing deployment.

Two systems commonly filed under PSI that do not actually use it, and are worth
knowing as contrasts:

- **Signal contact discovery** — Signal documented an Intel SGX enclave and ORAM
  design, not a PSI protocol. Signal's own writeup names private set
  intersection among the options that "don't work" for them, alongside bloom filters
  and PIR. This describes that published design, not necessarily Signal's current
  implementation ([Private Contact Discovery](https://signal.org/blog/private-contact-discovery/),
  [ORAM update](https://signal.org/blog/building-faster-oram/)).
- **DP3T / Google-Apple Exposure Notification** — a historical decentralized design
  in which clients matched downloaded diagnosis keys on-device rather than running
  two-party PSI. Apple says Exposure Notification has been unavailable since
  September 18, 2023
  ([Apple Developer](https://developer.apple.com/exposure-notification/),
  [DP3T documents](https://github.com/DP-3T/documents)).

Modern high-performance PSI (KKRT16, PaXoS, VOLE-PSI) builds on oblivious PRFs
and related oblivious-transfer/VOLE techniques. Ristretto255 is a distinct
prime-order group abstraction that can be implemented using Curve25519; it is not
the X25519 key-agreement function or the Signal Double Ratchet
([RFC 9496](https://www.rfc-editor.org/rfc/rfc9496.html)).

## How to Run Locally

```bash
git clone https://github.com/systemslibrarian/crypto-lab-psi-gate
cd crypto-lab-psi-gate
npm install
npm run dev
```

## The DH-PSI Protocol

```
Group G with generator g, prime order q (ristretto255).
Hash function H: {0,1}* → G  (hash-to-curve, RFC 9380)

Alice has A = {a_1, ..., a_n}
Bob   has B = {b_1, ..., b_m}

Round 1 (Alice):  Pick random α.  Send X_i = α·H(a_i) shuffled.
Round 2 (Bob):    Validate every X_i.  Pick random β.
                  Send Y_i = β·X_i and Z_j = β·H(b_j) shuffled.
Round 3 (Alice):  Validate every Y_i and Z_j.  Compute W_j = α·Z_j.
                  Intersection = {a_i : Y_i ∈ {W_j}}.
```

Validation is `isValidPoint` and it runs on every point that arrives from the
counterparty, in both DH-PSI (`psi.ts`) and OPRF-PSI (`oprf-psi.ts`), before any
scalar touches it. Ristretto255 makes non-canonical encodings and torsion points
undecodable, but the identity O is a perfectly valid encoding, and β·O = O would
collapse every Y_i to a single point. That one is caught only by the check.
Exhibit 4's injection probe feeds each malicious encoding through `bobRound2`
itself and reports what the protocol did with it.

**Why it works:** A shared element gets both α and β applied to it, and scalar
multiplication is commutative — `β·(α·H(x)) = α·(β·H(x)) = αβ·H(x)` — so Alice's
`Y_i` and Bob's `W_j` for that element are the *same curve point, byte-for-byte*.
That collision is the intersection. Every element ends up with both scalars,
matched or not. Two different elements hash to different points (except with
negligible probability), and multiplying by the same αβ keeps different points
different, so they do not match. Exhibit 2 lets you watch the two
blinding orders converge onto that identical point; the DDH assumption is what
makes every non-colliding point unlinkable to its plaintext.

## Six Exhibits and the Challenge

| # | Exhibit | What you see |
|---|---------|--------------|
| 1 | Contact Discovery Problem | PrayerWarriors.Mobi scenario; naive vs PSI approach |
| 2 | Protocol Walkthrough | Plain-language padlock primer, then each email tracked as a stable colour/icon chip through H(x) → single- → double-blind, until the two blinding orders of a shared element snap onto the same byte-identical point |
| 3 | Live Simulator | Paste your own sets; run PSI instantly, with a side-by-side alignment grid of double-blinded values (from the same execution as the result above it) and a reveal-plaintext toggle |
| 4 | Attack Demos | Set size inflation, dictionary attack, scalar reuse, malformed-point injection (each candidate encoding fed through `psi.ts`'s real receive path, not just through `isValidPoint`), malicious OPRF publication |
| 5 | Deployments and Application Patterns | Sourced Apple and Google PSI examples, neighboring Meta MPC, a clearly labeled healthcare use case, plus Signal and DP3T as non-PSI contrasts |
| 6 | Cryptographer's Lab | Test vectors, wire transcript, benchmarks, security argument, PSI protocol comparison |
| 7 | Challenge | Write the dictionary attack in Python inside the page and measure it over fresh games (see below) |

### Cryptographer's Lab (Exhibit 6)

For reviewers and implementers who need byte-level rigor:

- **Canonical test vectors** — fixed inputs (α seed = `…0007`, β seed = `…000b`,
  A = `{alice,bob,mom}@example.com`, B = `{bob,mom,eve}@example.com`) produce a
  deterministic trace. Any implementation of this exact `PSI-GATE-v1` profile —
  including its custom domain-separation tag and scalar encoding — must reproduce
  every H(x), X_i, Y_i, Z_j, and W_j byte-for-byte. Generic DH-PSI or ristretto255
  implementations need not do so.
- **Wire-format transcript** — every ristretto point on the wire as a 32-byte
  hex dump, color-coded by sender. Verifies linear O(n+m) communication.
- **Benchmarks** — live measurement of `hashToPoint`, `scalarMul`,
  `randomScalar`, and end-to-end PSI at multiple set sizes in your browser.
- **DDH pseudorandomness sampler** — bins the output bytes of α·H(x) over 5,000
  fresh inputs and runs a two-sided χ² test against uniform (df = 255, exact
  quantiles for α = 0.05 and α = 0.01). Byte positions 1–30 carry the test; byte
  0 and byte 31 are charted *separately* because RFC 9496 pins them — a ristretto
  encoding is the canonical encoding of an even field element below 2²⁵⁵ − 19, so
  byte 0 is always even and byte 31 never reaches `0x80`. Both constraints are
  measured on each run rather than asserted. Pooling all 32 positions is what
  makes a "flatness" test fail on correct data, and the sharper lesson is the
  one the panel states: pseudorandomness of the group element is not uniformity
  of its encoding.
- **Simulator-based security argument** — sketches of the simulators for
  corrupt Alice and corrupt Bob under DDH; honest list of what this
  implementation is NOT (constant-time, malicious-secure, side-channel hardened,
  formally verified).
- **Protocol comparison** — DH-PSI vs OPRF-PSI vs KKRT16 vs CM20 vs PaXoS/VOLE-PSI
  vs FHE-PSI, with communication, computation, security model, and year.

## Stack

- **Vite + TypeScript strict** — `noUnusedLocals`, `noUnusedParameters`, full strict mode
- **`@noble/curves`** — ristretto255 via `ristretto255_hasher` (RFC 9380 hash-to-curve, RFC 9496 ristretto encoding)
- **Vitest + GitHub Actions** — golden test vectors, randomized property tests, CI on supported Node 22 and 24 releases
- **Web Worker offload** — `src/psi-worker.ts` keeps the UI responsive during 1k+ PSI runs and DDH sampling
- **Content Security Policy** — no remote sources, `connect-src 'self'`, `worker-src 'self' blob:`.
  `script-src` pins the page's two inline scripts by their SHA-256 hashes. The Challenge runs
  Python (Pyodide, WebAssembly) inside the page, so `script-src` also names the one inline script
  of the Python runner's frame by its hash, and allows `'wasm-unsafe-eval'` and `blob:`. It allows
  no other host, no `'unsafe-inline'` for scripts and no `'unsafe-eval'`; `tests/csp.test.ts` pins
  the whole policy and recomputes the hashes. The policy has no `frame-ancestors`:
  browsers ignore that directive in a `<meta>` element, and protection against framing would need
  an HTTP header, which GitHub Pages cannot send.
- **No backends, no server** — GitHub Pages static deployment
- **No `Math.random()`** — all randomness via `crypto.getRandomValues`

## Protocols

Two alternative protocols are implemented and can be toggled in Exhibit 3:

- **DH-PSI** (`src/psi.ts`) — the three-round Meadows/HFH protocol; pedagogical baseline.
- **Basic OPRF-PSI** (`src/oprf-psi.ts`) — a simplified exponentiation construction
  inspired by the adaptive-PSI line of work including Jarecki-Liu 2010. Bob publishes
  PRF tags once; Alice queries with a per-query α and unblinds with α⁻¹. This demo omits
  JL10's malicious-security machinery and must not be described as the full JL10 protocol
  ([publication](https://doi.org/10.1007/978-3-642-15317-4_26)).

## Challenge: learn Bob's whole list with a dictionary attack

The last tab, **Challenge**, is a Python exercise that runs inside the page (Pyodide). It follows
Exhibit 4's dictionary attack: the student writes it and measures how often it works.

- **What the program receives.** `def recover(oracle) -> list[str]:` plays Alice in the lab's own
  DH-PSI protocol. `oracle.info()` gives the range of invented numbers (`"first"`, `"last"`), Alice's
  address book of 5 numbers (`"contacts"`, 2 of them on Bob's list) and the limits.
  `oracle.hash_to_group(texts)`, `oracle.random_scalar()` and `oracle.multiply(alpha, points)` are
  free helpers that call `hashToPoint`, `randomScalar` and `scalarMul` from `src/group.ts`.
  `oracle.bob_round2(points)` is one run of Round 2 by the lab's own `bobRound2` (`src/psi.ts`), with
  a new β and a new order of Z in every run.
- **Limits.** Bob answers at most 20 points in one run and 50 points in one game. The helpers allow
  32 calls in one game and 50 items in one call.
- **What it must return.** A list of distinct numbers as text, each in the game's range.
- **Win rule.** Every returned number is on Bob's list, and every number on Bob's list is returned.
  Each part is judged and explained on its own. A malformed answer, a broken limit or an exception
  ends the game as an error, never as a win.
- **Exercises and predictions.** `psi-small-range` (555-0100 to 555-0149, 50 numbers): the worked
  attack puts the whole range into three runs of 20, 20 and 10 points and wins every game. The
  starter (one honest run with the address book) and the control (the attack with the address book
  in place of the range) win none: an honest Alice learns only 2 of Bob's 6 numbers. A blind guess
  wins 1 game in 15,890,700. `psi-large-range` (555-0100 to 555-0599, 500 numbers): the same budget
  tests 10% of the range, so the same program finds 0.6 numbers per game on average and all 6 in
  C(50, 6) / C(500, 6), about 1 game in 1.3 million. A limit per user helps only when the range is
  much larger than the limit.
- **The Python kit** (`python/`, also offered as `psi-gate-python-kit.zip` on the page) plays the
  same games on a student's computer with the Python standard library: starters, worked solutions,
  `oracle.py`, `run_game.py`, ristretto255 written from RFC 9496 and RFC 9380 in
  `labkit/ristretto255.py`, and its own tests. Its fixture holds the published vectors of RFC 9380
  Appendix K.3 and RFC 9496 Appendix A, game values computed with libsodium and Python's `hashlib`,
  and two hash values of unusual texts computed with Cloudflare CIRCL. Like the page, the kit counts
  a text in UTF-16 code units and encodes it as the browser's `TextEncoder` does.
- **The security policy.** Before this Challenge, the page's security policy (the rules for what the
  browser may run there) was stricter: it ran only the page's own script files and two small scripts
  that it listed in advance. Now it also runs WebAssembly and scripts that the page makes
  while it runs, so that the student's Python can run there. A script written inside the page still
  runs only if the policy lists it. It still forbids requests to any other site, and it still forbids eval (running a text as JavaScript code).
  The page says the same under the editor.

Background on enumeration in deployed contact discovery: "All the Numbers are US: Large-scale Abuse
of Contact Discovery in Mobile Messengers", NDSS 2021,
[doi:10.14722/ndss.2021.23159](https://doi.org/10.14722/ndss.2021.23159).

## Build & Verify

```
npm test                         # the Python kit (20 tests), then Vitest (64 tests: group ops, DH-PSI,
                                 # OPRF-PSI, attacks, test vectors, the Challenge game, the security policy)
npm run test:unit                # Vitest only
npm run test:python              # the Python kit only
npm run test:challenge-mutations # 62 deliberate mistakes in the Challenge game, each caught by its test
npm run test:a11y                # Playwright: accessibility gate, claims and the Challenge in the browser
npm run test:watch
```

CI runs on every push/PR via `.github/workflows/deploy.yml`: typecheck, `npm test`,
production build, dependency audit, and the Playwright claims/accessibility gate, which
includes `e2e/challenge.spec.ts`.
Only a successful non-PR run can configure and deploy GitHub Pages.

## GitHub Topics

`cryptography` `private-set-intersection` `psi` `secure-computation`
`contact-discovery` `ristretto255` `diffie-hellman` `ddh` `signal-protocol`
`privacy-preserving` `browser-demo` `educational` `typescript` `vite`

## Further reading

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **Original DH-PSI matchmaking protocol.** C. Meadows. A More Efficient Cryptographic Matchmaking Protocol for Use in the Absence of a Continuously Available Third Party. IEEE Symposium on Security and Privacy, IEEE, 1986. [doi:10.1109/SP.1986.10022](https://doi.org/10.1109/SP.1986.10022). Lets two users find out whether they hold matching credentials without revealing them unless they match, with a trusted party needed only at sign-up; the lab dates its three-round DH-PSI protocol to this paper.
- **ristretto255 specification.** H. de Valence, J. Grigg, M. Hamburg, I. Lovecruft, G. Tankersley, F. Valsorda. The ristretto255 and decaf448 Groups. RFC 9496, RFC Editor, 2023. [doi:10.17487/RFC9496](https://doi.org/10.17487/RFC9496). The group and encoding reference for the PSI implementation.
- **Hash-to-curve specification.** A. Faz-Hernandez, S. Scott, N. Sullivan, R. S. Wahby, C. A. Wood. Hashing to Elliptic Curves. RFC 9380, RFC Editor, 2023. [doi:10.17487/RFC9380](https://doi.org/10.17487/RFC9380). The published hash-to-curve construction and encoding reference.
- **SHA-256 function specification.** National Institute of Standards and Technology (US). Secure Hash Standard (SHS). FIPS 180-4, NIST, 2015. [doi:10.6028/NIST.FIPS.180-4](https://doi.org/10.6028/NIST.FIPS.180-4). Defines the SHA-2 functions underlying the hash-to-group component. RFC 9380 and RFC 9496 separately specify the group mapping and encoding; a hash-function standard alone is not a complete PSI protocol.
- **Standardized OPRF comparison.** A. Davidson, A. Faz-Hernandez, N. Sullivan, C. A. Wood. Oblivious Pseudorandom Functions (OPRFs) Using Prime-Order Groups. RFC 9497, RFC Editor, 2023. [doi:10.17487/RFC9497](https://doi.org/10.17487/RFC9497). The standardized prime-order-group OPRF construction is a follow-on comparison for this lab’s simplified exponentiation OPRF-PSI exhibit. The simplified protocol here is not an RFC 9497 conformance implementation or a complete production PSI service.
- **Size-hiding PSI.** G. Ateniese, E. De Cristofaro, G. Tsudik. (If) Size Matters: Size-Hiding Private Set Intersection. Public Key Cryptography (PKC 2011), Springer, 2011. [doi:10.1007/978-3-642-19379-8_10](https://doi.org/10.1007/978-3-642-19379-8_10). A private set intersection protocol built to hide the size of a set: the protocol that Attack 1 names (ePrint 2010/220) for the set-size leak of plain DH-PSI, where each party sees how many elements the other holds.
- **Contact-discovery enumeration attack.** C. Hagen, C. Weinert, C. Sendner, A. Dmitrienko, T. Schneider. All the Numbers are US: Large-scale Abuse of Contact Discovery in Mobile Messengers. Network and Distributed System Security Symposium (NDSS), Internet Society, 2021. [doi:10.14722/ndss.2021.23159](https://doi.org/10.14722/ndss.2021.23159). Queries 10% of US mobile numbers on WhatsApp and all of them on Signal through contact discovery, reverses hashed phone numbers, and proposes ways to limit such crawling: the enumeration of a small number space that Attack 2 and the Challenge carry out.
- **Small-subgroup and invalid-curve attacks on Diffie-Hellman protocols.** C. Cremers, D. Jackson. Prime, Order Please! Revisiting Small Subgroup and Invalid Curve Attacks on Protocols using Diffie-Hellman. IEEE Computer Security Foundations Symposium (CSF), IEEE, 2019. [doi:10.1109/CSF.2019.00013](https://doi.org/10.1109/CSF.2019.00013). Shows that protocols proven secure in prime-order groups meet small-subgroup and invalid-curve points in real implementations, and models mitigations such as excluding low-order elements: the class of malformed points that Attack 4 feeds to the receive path.

<!-- END GENERATED FURTHER READING -->

The page and this list share `src/reading.json`. Run `npm run reading:write` in the application directory after editing it; the build runs `npm run reading:check`. [The verification record](docs/doi-verification.json) records bibliographic metadata and editions. Existing cryptographic code and dated research claims are unchanged.

## Related demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [OPAQUE Gate](https://systemslibrarian.github.io/crypto-lab-opaque-gate/)
- [OT Gate](https://systemslibrarian.github.io/crypto-lab-ot-gate/)
- [Oblivious Shelf](https://systemslibrarian.github.io/crypto-lab-oblivious-shelf/)
- [Paillier Gate](https://systemslibrarian.github.io/crypto-lab-paillier-gate/)
- [Silent Tally](https://systemslibrarian.github.io/crypto-lab-silent-tally/)

<!-- END GENERATED RELATED DEMOS -->

---

*Part of the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*
