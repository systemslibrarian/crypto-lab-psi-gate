import { ristretto255_hasher } from '@noble/curves/ed25519.js';
import type { StudentGame } from 'crypto-lab-hidden-bit/experiments';
import { describe, expect, it } from 'vitest';

import {
  BATCH_LIMIT,
  BUDGET,
  CONTACTS,
  GROUP_ORDER,
  HELPER_CALLS,
  RANGES,
  REQUEST_LIMIT,
  SERVER_USERS,
  SHARED_CONTACTS,
  TEXT_LIMIT,
  createDictionaryChallenge,
  evaluateRecovery,
  explainRecovery,
  randomPlan,
  rangeOf,
  readAnswer,
  type GamePlan,
  type RangeExercise,
} from '../src/challenge/dictionary-attack.ts';
import fixtureText from '../python/fixtures/dictionary-attack.json?raw';
import { HASH_TO_CURVE_DST, hashToPoint, isValidPoint, pointToHex, scalarMul } from '../src/group.ts';

/** RFC 9380 and RFC 9496 vectors, and game values computed with libsodium and hashlib. */
const fixture = JSON.parse(fixtureText) as {
  group_order: string;
  dst: string;
  rfc9496_multiples: string[];
  rfc9496_invalid: string[];
  hash_to_group: Record<string, string>;
  protocol: { alpha: string; beta: string; alice: string[]; bob: string[]; X: string[]; Y: string[]; Z: string[]; W: string[]; shared: string[] };
  text_encoding: { items: { text: string; utf8: string; length: number; point: string }[] };
};

const bytes = (hex: string): Uint8Array => Uint8Array.from(hex.match(/../g)!, (pair) => parseInt(pair, 16));
const hex = (value: Uint8Array): string => pointToHex(value);
type Game = StudentGame<string[]>;
type Info = { first: string; last: string; contacts: string[]; request_limit: number; budget: number };
type Reply = { Y: Uint8Array[]; Z: Uint8Array[] };

const call = async <T>(game: Game, name: string, argument: unknown = []): Promise<T> =>
  await game.oracles[name]!(argument) as unknown as T;

/** The worked attack of the Python kit, step by step: every number of the range, in runs of at most 20. */
async function attack(game: Game, candidates?: (info: Info) => string[]): Promise<string[]> {
  const info = await call<Info>(game, 'info');
  const first = Number(info.first.slice(4));
  const last = Number(info.last.slice(4));
  const numbers = candidates
    ? candidates(info)
    : Array.from({ length: last - first + 1 }, (_, index) => `555-${String(first + index).padStart(4, '0')}`).slice(0, info.budget);
  const found: string[] = [];
  for (let start = 0; start < numbers.length; start += info.request_limit) {
    const chunk = numbers.slice(start, start + info.request_limit);
    const alpha = await call<Uint8Array>(game, 'random_scalar');
    const xs = await call<Uint8Array[]>(game, 'multiply', [alpha, await call<Uint8Array[]>(game, 'hash_to_group', chunk)]);
    const reply = await call<Reply>(game, 'bob_round2', xs);
    const ws = new Set((await call<Uint8Array[]>(game, 'multiply', [alpha, reply.Z])).map(hex));
    chunk.forEach((number, index) => { if (ws.has(hex(reply.Y[index]!))) found.push(number); });
  }
  return found;
}

const play = async (game: Game, answer: string[]) => await game.finish(game.parseResult(answer));

const PLAN: GamePlan = {
  exercise: 'small-range',
  users: ['555-0101', '555-0117', '555-0123', '555-0130', '555-0141', '555-0149'],
  contacts: ['555-0100', '555-0117', '555-0120', '555-0136', '555-0149'],
};

describe('PSI dictionary-attack Challenge', () => {
  it('pins the limits, the ranges and what info() discloses', async () => {
    expect([SERVER_USERS, CONTACTS, SHARED_CONTACTS, REQUEST_LIMIT, BUDGET, BATCH_LIMIT, HELPER_CALLS, TEXT_LIMIT])
      .toEqual([6, 5, 2, 20, 50, 50, 32, 64]);
    expect(RANGES).toEqual({ 'small-range': { first: 100, size: 50 }, 'large-range': { first: 100, size: 500 } });
    expect(GROUP_ORDER).toBe(ristretto255_hasher.Point.Fn.ORDER);
    expect(GROUP_ORDER.toString()).toBe(fixture.group_order);
    const info = await call<Info>(createDictionaryChallenge('small-range', { plan: PLAN }), 'info');
    expect(info).toEqual({ first: '555-0100', last: '555-0149', contacts: PLAN.contacts, request_limit: 20, budget: 50 });
    const large = await call<Info>(createDictionaryChallenge('large-range', { plan: { ...PLAN, exercise: 'large-range' } }), 'info');
    expect([large.first, large.last]).toEqual(['555-0100', '555-0599']);
    expect(JSON.stringify(info)).not.toContain('555-0101');
  });

  it('reproduces the RFC 9496 vectors and the libsodium values with the own functions of the lab', async () => {
    const generator = bytes(fixture.rfc9496_multiples[1]!);
    fixture.rfc9496_multiples.slice(1).forEach((encoding, index) => {
      expect(hex(scalarMul(bytes((index + 1).toString(16).padStart(64, '0')), generator))).toBe(encoding);
      expect(isValidPoint(bytes(encoding))).toBe(true);
    });
    for (const encoding of [...fixture.rfc9496_invalid, fixture.rfc9496_multiples[0]!]) expect(isValidPoint(bytes(encoding))).toBe(false);
    expect(HASH_TO_CURVE_DST).toBe(fixture.dst);
    for (const [number, point] of Object.entries(fixture.hash_to_group)) expect(hex(hashToPoint(number))).toBe(point);
    const { alpha, beta, alice, bob, X, Y, Z, W } = fixture.protocol;
    expect(alice.map((a) => hex(scalarMul(bytes(alpha), hashToPoint(a))))).toEqual(X);
    expect(X.map((x) => hex(scalarMul(bytes(beta), bytes(x))))).toEqual(Y);
    expect(bob.map((b) => hex(scalarMul(bytes(beta), hashToPoint(b))))).toEqual(Z);
    expect(Z.map((z) => hex(scalarMul(bytes(alpha), bytes(z))))).toEqual(W);
    expect(alice.filter((_, index) => W.includes(Y[index]!))).toEqual(fixture.protocol.shared);
    // The game's helpers give the same values.
    const game = createDictionaryChallenge('small-range', { plan: PLAN });
    const hashed = await call<Uint8Array[]>(game, 'hash_to_group', alice);
    expect(hashed.map(hex)).toEqual(alice.map((a) => fixture.hash_to_group[a]));
    expect((await call<Uint8Array[]>(game, 'multiply', [bytes(alpha), hashed])).map(hex)).toEqual(X);
    // A lone surrogate becomes U+FFFD and a length counts UTF-16 code units, as in the kit.
    for (const item of fixture.text_encoding.items) {
      expect(hex(new TextEncoder().encode(item.text))).toBe(item.utf8);
      expect(item.text.length).toBe(item.length);
      expect(hex(hashToPoint(item.text))).toBe(item.point);
    }
    const odd = await call<Uint8Array[]>(game, 'hash_to_group', fixture.text_encoding.items.map((item) => item.text));
    expect(odd.map(hex)).toEqual(fixture.text_encoding.items.map((item) => item.point));
  });

  it('is won by the whole range in runs of 20 and never by the address book alone', async () => {
    for (let trial = 0; trial < 2; trial += 1) {
      const game = createDictionaryChallenge('small-range');
      expect(await play(game, await attack(game))).toMatchObject({ won: true, title: "Bob's whole list recovered" });
      const control = createDictionaryChallenge('small-range');
      expect(await play(control, await attack(control, (info) => info.contacts)))
        .toMatchObject({ won: false, title: 'Some numbers are missing' });
    }
  });

  it('cannot be won in the large range: the budget reaches only the first 50 of 500 numbers', async () => {
    // Bob's list lies outside the first 50 numbers here, so the result is certain. In a fresh game all
    // 6 numbers lie in the tested 10% with probability C(50, 6) / C(500, 6), about 7.5e-7.
    const plan: GamePlan = { exercise: 'large-range', users: ['555-0120', '555-0200', '555-0310', '555-0420', '555-0555', '555-0599'], contacts: PLAN.contacts };
    const game = createDictionaryChallenge('large-range', { plan });
    const found = await attack(game);
    expect(found).toEqual(['555-0120']);
    const outcome = await play(game, found);
    expect(outcome).toMatchObject({ won: false, title: 'Some numbers are missing' });
    expect(outcome.detail).toContain('This range has 500 numbers, and the budget of 50 points can test at most 10% of them.');
  });

  it('draws a new list, a new address book, a new beta and a new order of Z in every game', async () => {
    const plans = Array.from({ length: 4 }, () => randomPlan('small-range'));
    expect(new Set(plans.map((plan) => plan.users.join())).size).toBe(4);
    expect(new Set(plans.map((plan) => plan.contacts.join())).size).toBeGreaterThan(1);
    for (const plan of [...plans, randomPlan('large-range')]) {
      const range = rangeOf(plan.exercise);
      expect(new Set(plan.users).size).toBe(SERVER_USERS);
      expect(plan.users.every((number) => range.includes(number))).toBe(true);
      expect(new Set(plan.contacts).size).toBe(CONTACTS);
      expect(plan.contacts.filter((number) => plan.users.includes(number))).toHaveLength(SHARED_CONTACTS);
      expect([...plan.users].sort()).toEqual(plan.users);
      expect([...plan.contacts].sort()).toEqual(plan.contacts);
    }
    // The other numbers in the address book are drawn too, not taken from the start of the range.
    const others = (plan: GamePlan) => plan.contacts.filter((number) => !plan.users.includes(number)).join();
    const lowest = (plan: GamePlan) => rangeOf(plan.exercise).filter((number) => !plan.users.includes(number)).slice(0, 3).join();
    expect(plans.some((plan) => others(plan) !== lowest(plan))).toBe(true);
    const game = createDictionaryChallenge('small-range', { plan: PLAN });
    const x = await call<Uint8Array[]>(game, 'hash_to_group', ['555-0117']);
    const [first, second] = [await call<Reply>(game, 'bob_round2', x), await call<Reply>(game, 'bob_round2', x)];
    expect(hex(first.Y[0]!)).not.toBe(hex(second.Y[0]!));
    expect(first.Z).toHaveLength(SERVER_USERS);
    // Z is Bob's list in a new order in every run. Y follows the order of the points sent (Bob's sorted
    // list here); Z keeps that order in one run with probability 1/720, in three runs about 1 in 3.7e8.
    const listed = await call<Uint8Array[]>(game, 'hash_to_group', [...PLAN.users]);
    const orders: string[] = [];
    for (let run = 0; run < 3; run += 1) {
      const reply = await call<Reply>(game, 'bob_round2', listed);
      expect(new Set(reply.Z.map(hex))).toEqual(new Set(reply.Y.map(hex)));
      orders.push(reply.Z.map((z) => reply.Y.findIndex((y) => hex(y) === hex(z))).join());
    }
    expect(orders.some((order) => order !== '0,1,2,3,4,5')).toBe(true);
    const zs = await call<Uint8Array>(game, 'random_scalar');
    expect(hex(zs)).not.toBe(hex(await call<Uint8Array>(game, 'random_scalar')));
  });

  it('needs no wrong number and every number on the list of Bob, each on its own', () => {
    const users = PLAN.users;
    const all = { noFalse: true, complete: true, won: true };
    const parts = (answer: string[]) => { const { noFalse, complete, won } = evaluateRecovery(answer, users); return { noFalse, complete, won }; };
    expect(parts([...users].reverse())).toEqual(all);
    expect(parts(users.slice(1))).toEqual({ ...all, complete: false, won: false });
    expect(parts([...users, '555-0100'])).toEqual({ ...all, noFalse: false, won: false });
    expect(parts(['555-0100', ...users.slice(1)])).toEqual({ noFalse: false, complete: false, won: false });
    expect(parts([])).toEqual({ ...all, complete: false, won: false });
    expect(evaluateRecovery(['555-0100', '555-0117'], users)).toMatchObject({ found: ['555-0117'], notOnList: ['555-0100'] });
  });

  it('names the first thing that went wrong in plain words', () => {
    const explain = (answer: string[], use = { points: 50, runs: 3 }, plan = PLAN) => {
      const { title, detail } = explainRecovery(evaluateRecovery(answer, plan.users), plan, use);
      return `${title}: ${detail}`;
    };
    expect(explain([...PLAN.users])).toBe(
      "Bob's whole list recovered: You named all 6 numbers on Bob's list and no other number. Your program sent 50 points to Bob in 3 runs of the protocol. An honest Alice with this address book learns only 2 of them.",
    );
    expect(explain(['555-0100', '555-0101'], { points: 1, runs: 1 })).toBe(
      "Some numbers are not on Bob's list: Not on Bob's list: 555-0100. Bob's list was: 555-0101, 555-0117, 555-0123, 555-0130, 555-0141, 555-0149. Your program sent 1 point to Bob in 1 run of the protocol.",
    );
    expect(explain(['555-0117', '555-0149'], { points: 5, runs: 1 })).toBe(
      "Some numbers are missing: You found 2 of the 6 numbers on Bob's list. Missing: 555-0101, 555-0123, 555-0130, 555-0141. Your program sent 5 points to Bob in 1 run of the protocol. This range has 50 numbers, and the budget of 50 points can test all of them.",
    );
  });

  it('refuses a wrong answer, a wrong argument, too many items and too many calls', async () => {
    const answer = (raw: unknown, exercise: RangeExercise = 'small-range') => () => readAnswer(raw, exercise);
    expect(answer(['555-0101', '555-0149'])()).toEqual(['555-0101', '555-0149']);
    expect(answer([])()).toEqual([]);
    expect(answer('555-0101')).toThrow(/must return a list of numbers as text \(list\[str\]\).*You returned one text/);
    expect(answer({ numbers: [] })).toThrow(/must return a list of numbers as text/);
    expect(answer([new TextEncoder().encode('555-0101')])).toThrow(/Item 0 of your list is bytes.*\.decode\(\)/);
    expect(answer(['555-0101', 101])).toThrow(/Item 1 of your list is not text/);
    expect(answer(['5550101'])).toThrow(/is not a number of the form 555-0123/);
    expect(answer(['555-0150'])).toThrow(/555-0150, is outside this game's range, 555-0100 to 555-0149/);
    expect(answer(['555-0150'], 'large-range')()).toEqual(['555-0150']);
    expect(answer(['555-0600'], 'large-range')).toThrow(/outside this game's range, 555-0100 to 555-0599/);
    expect(answer(['555-0101', '555-0101'])).toThrow(/555-0101 appears twice/);
    // The game reads its answer with these rules and its own range.
    const parse = createDictionaryChallenge('small-range', { plan: PLAN }).parseResult;
    expect(() => parse(['555-0101', '555-0101'])).toThrow(/appears twice/);
    expect(() => parse(['555-0150'])).toThrow(/outside this game's range/);

    const fresh = () => createDictionaryChallenge('small-range', { plan: PLAN });
    const refuses = async (name: string, argument: unknown, says: RegExp) => {
      const game = fresh();
      await expect(game.oracles[name]!(argument)).rejects.toThrow(says);
      await expect(game.oracles.info!([])).rejects.toThrow(/ended/);
    };
    const point = hashToPoint('555-0101');
    const scalar = bytes('07'.padStart(64, '0'));
    await refuses('info', 'contacts', /info\(\) with nothing between/);
    await refuses('random_scalar', 7, /random_scalar\(\) with nothing between/);
    await refuses('hash_to_group', '555-0100', /takes one list of texts/);
    await refuses('hash_to_group', [], /1 to 50 texts in one call, but you sent 0/);
    await refuses('hash_to_group', rangeOf('large-range').slice(0, 51), /1 to 50 texts in one call, but you sent 51/);
    await refuses('hash_to_group', ['555-0100', 555], /item 1 must be text with 1 to 64 characters/);
    await refuses('hash_to_group', ['x'.repeat(65)], /item 0 must be text with 1 to 64 characters/);
    await refuses('hash_to_group', ['555-0100', ''], /item 1 must be text with 1 to 64 characters/);
    // 33 emoji are 33 characters in Python but 66 UTF-16 code units here; the kit counts the same way.
    await refuses('hash_to_group', ['\u{1F600}'.repeat(33)], /item 0 must be text with 1 to 64 characters/);
    await refuses('multiply', [scalar], /takes a scalar and then a list of points/);
    await refuses('multiply', [scalar.slice(1), [point]], /the scalar must be 32 bytes/);
    await refuses('multiply', [new Uint8Array(32), [point]], /the scalar must be a number from 1 to l - 1/);
    await refuses('multiply', [bytes(GROUP_ORDER.toString(16).padStart(64, '0')), [point]], /from 1 to l - 1/);
    await refuses('multiply', [scalar, point], /takes a list of points/);
    await refuses('multiply', [scalar, Array(51).fill(point)], /1 to 50 points in one call, but you sent 51/);
    await refuses('multiply', [scalar, [point, new Uint8Array(32)]], /point 1 is not a valid ristretto255 point/);
    await refuses('multiply', [scalar, [bytes(fixture.rfc9496_invalid[0]!)]], /point 0 is not a valid ristretto255 point/);
    await refuses('multiply', [scalar, [point.slice(1)]], /point 0 must be 32 bytes/);
    await refuses('bob_round2', point, /takes a list of points/);
    await refuses('bob_round2', [], /1 to 20 points in one call, but you sent 0/);
    await refuses('bob_round2', Array(21).fill(point), /1 to 20 points in one call, but you sent 21/);
    await refuses('bob_round2', ['555-0100'], /point 0 must be 32 bytes/);
    await refuses('bob_round2', [point, new Uint8Array(32)], /Bob received X_i from Alice: element 1 is not a valid ristretto255 group point/);

    const spender = fresh();
    for (const size of [20, 20]) await spender.oracles.bob_round2!(Array(size).fill(point));
    await expect(spender.oracles.bob_round2!(Array(11).fill(point))).rejects.toThrow(/allows 50 queries in total.*brings your total to 51/);
    const exact = fresh();
    for (const size of [20, 20, 10]) await exact.oracles.bob_round2!(Array(size).fill(point));

    const helper = fresh();
    for (let index = 0; index < HELPER_CALLS; index += 1) await helper.oracles.info!([]);
    await expect(helper.oracles.random_scalar!([])).rejects.toThrow(/at most 32 calls to its public helper oracles/);
  });

  it('records the list, the answer and how the protocol was used', async () => {
    const game = createDictionaryChallenge('small-range', { plan: PLAN });
    const outcome = await play(game, await attack(game));
    expect(outcome.record).toEqual({
      exercise: 'small-range',
      range: '555-0100 to 555-0149',
      bob_list: PLAN.users,
      address_book: PLAN.contacts,
      returned: PLAN.users,
      points_sent: 50,
      protocol_runs: 3,
      found: PLAN.users,
      not_on_list: [],
      missing: [],
      no_false_numbers: true,
      complete: true,
    });
    const lost = createDictionaryChallenge('small-range', { plan: PLAN });
    expect((await play(lost, ['555-0100', '555-0117'])).record).toMatchObject({
      returned: ['555-0100', '555-0117'],
      points_sent: 0,
      protocol_runs: 0,
      found: ['555-0117'],
      not_on_list: ['555-0100'],
      missing: ['555-0101', '555-0123', '555-0130', '555-0141', '555-0149'],
      no_false_numbers: false,
      complete: false,
    });
  });
});
