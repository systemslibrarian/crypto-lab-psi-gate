/**
 * Challenge game: a dishonest Alice learns Bob's whole list in the lab's own DH-PSI protocol.
 *
 * Every game gives Bob, the server of an invented contact app, a new list of invented phone
 * numbers, and gives Alice a new address book. The student's program plays Alice. It may run the
 * protocol several times, but Bob answers at most REQUEST_LIMIT points per run and BUDGET points
 * per game. Every protocol step is the lab's own code: `hashToPoint`, `scalarMul` and
 * `isValidPoint` from group.ts, and `bobRound2` from psi.ts, which draws a fresh β and shuffles Z
 * in every run. The answer is judged against Bob's list. Nothing here re-implements the protocol.
 */

import {
  createBudgetedGame,
  type KitJudgement,
  type KitLogEntry,
  type StudentGame,
  type WireValue,
} from 'crypto-lab-hidden-bit/experiments';

import { hashToPoint, isValidPoint, randomScalar, scalarMul } from '../group.js';
import { bobRound2 } from '../psi.js';

export type RangeExercise = 'small-range' | 'large-range';
export const EXERCISES: readonly RangeExercise[] = ['small-range', 'large-range'];

/** Every number in a game is 555- and four digits, from `first` to `first + size - 1`. */
export const RANGES: Readonly<Record<RangeExercise, { readonly first: number; readonly size: number }>> = {
  'small-range': { first: 100, size: 50 },
  'large-range': { first: 100, size: 500 },
};
/** Numbers on Bob's list. */
export const SERVER_USERS = 6;
/** Numbers in Alice's own address book, and how many of them are on Bob's list. */
export const CONTACTS = 5;
export const SHARED_CONTACTS = 2;
/** Points that Bob answers in one run of the protocol. */
export const REQUEST_LIMIT = 20;
/** Points that Bob answers in one game, over all runs. */
export const BUDGET = 50;
/** Items in one call of hash_to_group() or multiply(). */
export const BATCH_LIMIT = 50;
/** Calls of the free helpers info(), hash_to_group(), random_scalar() and multiply() in one game. */
export const HELPER_CALLS = 32;
/** Characters in one text for hash_to_group(). */
export const TEXT_LIMIT = 64;
/** The order l of ristretto255 (RFC 9496, section 4). Scalars are 1 <= s < l, 32 bytes, big-endian. */
export const GROUP_ORDER = 2n ** 252n + 27742317777372353535851937790883648493n;

const NUMBER_FORM = /^555-\d{4}$/;

/** The text of one number, for example 555-0123. */
export const phoneNumber = (n: number): string => `555-${String(n).padStart(4, '0')}`;

/** Every number of an exercise's range, in order. */
export function rangeOf(exercise: RangeExercise): string[] {
  const { first, size } = RANGES[exercise];
  return Array.from({ length: size }, (_, index) => phoneNumber(first + index));
}

/** The random choices of one game. */
export interface GamePlan {
  readonly exercise: RangeExercise;
  /** Bob's list, sorted. */
  readonly users: readonly string[];
  /** Alice's address book, sorted: SHARED_CONTACTS numbers on Bob's list and the others not. */
  readonly contacts: readonly string[];
}

/** A whole number from 0 to bound - 1. Every value is equally likely. */
function randomBelow(bound: number): number {
  const limit = Math.floor(0x1_0000_0000 / bound) * bound;
  for (;;) {
    const value = crypto.getRandomValues(new Uint32Array(1))[0]!;
    if (value < limit) return value % bound;
  }
}

/** `count` different items of `pool`, each choice equally likely. */
function pick(pool: readonly string[], count: number): string[] {
  const rest = [...pool];
  const chosen: string[] = [];
  for (let index = 0; index < count; index += 1) {
    chosen.push(rest.splice(randomBelow(rest.length), 1)[0]!);
  }
  return chosen;
}

export function randomPlan(exercise: RangeExercise): GamePlan {
  const range = rangeOf(exercise);
  const users = pick(range, SERVER_USERS);
  const others = range.filter((number) => !users.includes(number));
  const contacts = [...pick(users, SHARED_CONTACTS), ...pick(others, CONTACTS - SHARED_CONTACTS)];
  return { exercise, users: users.sort(), contacts: contacts.sort() };
}

export interface RecoveryEvaluation {
  /** Every returned number is on Bob's list. */
  readonly noFalse: boolean;
  /** Every number on Bob's list was returned. */
  readonly complete: boolean;
  readonly won: boolean;
  /** Returned numbers that are on Bob's list. */
  readonly found: readonly string[];
  /** Returned numbers that are not on Bob's list. */
  readonly notOnList: readonly string[];
  /** Numbers on Bob's list that were not returned. */
  readonly missing: readonly string[];
}

/** State each part of the win rule on its own. */
export function evaluateRecovery(answer: readonly string[], users: readonly string[]): RecoveryEvaluation {
  const returned = new Set(answer);
  const found = answer.filter((number) => users.includes(number));
  const notOnList = answer.filter((number) => !users.includes(number));
  const missing = users.filter((number) => !returned.has(number));
  const noFalse = notOnList.length === 0;
  const complete = missing.length === 0;
  return { noFalse, complete, won: noFalse && complete, found, notOnList, missing };
}

/** What the program did with Bob, read from the game's log. */
export interface ProtocolUse {
  readonly points: number;
  readonly runs: number;
}

export function protocolUse(log: readonly KitLogEntry[]): ProtocolUse {
  const runs = log.filter((entry) => entry.method === 'bob_round2');
  return { runs: runs.length, points: runs.reduce((sum, entry) => sum + (entry.input as unknown[]).length, 0) };
}

const list = (numbers: readonly string[]): string => numbers.join(', ');

/** Say what happened in plain words, naming the first part of the rule that failed. */
export function explainRecovery(
  result: RecoveryEvaluation,
  plan: GamePlan,
  use: ProtocolUse,
): { readonly title: string; readonly detail: string } {
  const { size } = RANGES[plan.exercise];
  const runs = `Your program sent ${use.points} ${use.points === 1 ? 'point' : 'points'} to Bob in ${use.runs} ${use.runs === 1 ? 'run' : 'runs'} of the protocol.`;
  if (result.won) {
    return {
      title: "Bob's whole list recovered",
      detail: `You named all ${SERVER_USERS} numbers on Bob's list and no other number. ${runs} An honest Alice with this address book learns only ${SHARED_CONTACTS} of them.`,
    };
  }
  if (!result.noFalse) {
    return {
      title: "Some numbers are not on Bob's list",
      detail: `Not on Bob's list: ${list(result.notOnList)}. Bob's list was: ${list(plan.users)}. ${runs}`,
    };
  }
  const share = Math.round((Math.min(BUDGET, size) / size) * 100);
  return {
    title: 'Some numbers are missing',
    detail: `You found ${result.found.length} of the ${SERVER_USERS} numbers on Bob's list. Missing: ${list(result.missing)}. ${runs} This range has ${size} numbers, and the budget of ${BUDGET} points can test ${share >= 100 ? 'all of them' : `at most ${share}% of them`}.`,
  };
}

const ANSWER_SHAPE = 'recover(oracle) must return a list of numbers as text (list[str]), for example ["555-0103", "555-0127"].';

/** Read the returned list strictly. Anything malformed ends the game as an error. */
export function readAnswer(raw: unknown, exercise: RangeExercise): string[] {
  if (typeof raw === 'string') throw new Error(`${ANSWER_SHAPE} You returned one text. Put the numbers in a list.`);
  if (!Array.isArray(raw)) throw new Error(ANSWER_SHAPE);
  const range = rangeOf(exercise);
  const seen = new Set<string>();
  raw.forEach((item: unknown, index) => {
    if (item instanceof Uint8Array) throw new Error(`Item ${index} of your list is bytes. Return each number as text (str): add .decode().`);
    if (typeof item !== 'string') throw new Error(`Item ${index} of your list is not text. ${ANSWER_SHAPE}`);
    if (!NUMBER_FORM.test(item)) throw new Error(`Item ${index} of your list, "${item.slice(0, 20)}", is not a number of the form 555-0123.`);
    if (!range.includes(item)) throw new Error(`Item ${index} of your list, ${item}, is outside this game's range, ${range[0]} to ${range[range.length - 1]}.`);
    if (seen.has(item)) throw new Error(`${item} appears twice in your list. Name each number once.`);
    seen.add(item);
  });
  return raw as string[];
}

const isEmpty = (argument: unknown): boolean =>
  argument === null || argument === undefined || (Array.isArray(argument) && argument.length === 0);

function noArgument(argument: unknown, name: string): void {
  if (!isEmpty(argument)) throw new Error(`Call oracle.${name}() with nothing between the parentheses.`);
}

function readTexts(argument: unknown): string[] {
  const usage = 'oracle.hash_to_group takes one list of texts, for example oracle.hash_to_group(["555-0100", "555-0101"]).';
  if (!Array.isArray(argument)) throw new Error(usage);
  if (argument.length < 1 || argument.length > BATCH_LIMIT) {
    throw new Error(`oracle.hash_to_group takes 1 to ${BATCH_LIMIT} texts in one call, but you sent ${argument.length}.`);
  }
  argument.forEach((item: unknown, index) => {
    if (typeof item !== 'string' || item.length < 1 || item.length > TEXT_LIMIT) {
      throw new Error(`oracle.hash_to_group: item ${index} must be text with 1 to ${TEXT_LIMIT} characters.`);
    }
  });
  return argument as string[];
}

function readPoints(argument: unknown, where: string, limit: number): Uint8Array[] {
  if (!Array.isArray(argument)) throw new Error(`${where} takes a list of points (32 bytes each).`);
  if (argument.length < 1 || argument.length > limit) {
    throw new Error(`${where} takes 1 to ${limit} points in one call, but you sent ${argument.length}.`);
  }
  argument.forEach((item: unknown, index) => {
    if (!(item instanceof Uint8Array) || item.length !== 32) throw new Error(`${where}: point ${index} must be 32 bytes.`);
  });
  return argument as Uint8Array[];
}

function readScalar(value: unknown): Uint8Array {
  if (!(value instanceof Uint8Array) || value.length !== 32) {
    throw new Error('oracle.multiply: the scalar must be 32 bytes, as oracle.random_scalar() returns it.');
  }
  let s = 0n;
  for (const byte of value) s = (s << 8n) | BigInt(byte);
  if (s < 1n || s >= GROUP_ORDER) throw new Error('oracle.multiply: the scalar must be a number from 1 to l - 1 (32 bytes, big-endian).');
  return value;
}

function multiply(argument: unknown): Uint8Array[] {
  if (!Array.isArray(argument) || argument.length !== 2) {
    throw new Error('oracle.multiply takes a scalar and then a list of points, for example oracle.multiply(alpha, points).');
  }
  const scalar = readScalar(argument[0]);
  const points = readPoints(argument[1], 'oracle.multiply', BATCH_LIMIT);
  points.forEach((point, index) => {
    if (!isValidPoint(point)) throw new Error(`oracle.multiply: point ${index} is not a valid ristretto255 point (or it is the identity).`);
  });
  return points.map((point) => scalarMul(scalar, point));
}

export interface DictionaryGameOptions {
  /** A fixed plan for tests. Real games always draw a new one. */
  readonly plan?: GamePlan;
}

/** One fresh game for the browser Challenge. */
export function createDictionaryChallenge(
  exercise: RangeExercise,
  options: DictionaryGameOptions = {},
): StudentGame<string[]> {
  const plan = options.plan ?? randomPlan(exercise);
  const range = rangeOf(exercise);
  const info: WireValue = {
    first: range[0]!,
    last: range[range.length - 1]!,
    contacts: [...plan.contacts],
    request_limit: REQUEST_LIMIT,
    budget: BUDGET,
  };

  return createBudgetedGame<string[]>({
    budget: BUDGET,
    publicLimit: HELPER_CALLS,
    methods: {
      info: { counted: false, run: (argument) => { noArgument(argument, 'info'); return info; } },
      hash_to_group: { counted: false, run: (argument) => readTexts(argument).map((text) => hashToPoint(text)) },
      random_scalar: { counted: false, run: (argument) => { noArgument(argument, 'random_scalar'); return randomScalar(); } },
      multiply: { counted: false, run: multiply },
      bob_round2: {
        counted: true,
        cost: (argument) => (Array.isArray(argument) ? argument.length : 1),
        run(argument): WireValue {
          const points = readPoints(argument, 'oracle.bob_round2', REQUEST_LIMIT);
          // The lab's own Round 2: it validates every X_i, draws a fresh β and shuffles Z.
          const reply = bobRound2({ blindedElements: points }, [...plan.users]);
          return { Y: reply.doubleBlindedAliceElements, Z: reply.bobBlindedElements };
        },
      },
    },
    parseResult: (raw) => readAnswer(raw, exercise),
    judge(answer: string[], log: readonly KitLogEntry[]): KitJudgement {
      const result = evaluateRecovery(answer, plan.users);
      const use = protocolUse(log);
      return {
        won: result.won,
        ...explainRecovery(result, plan, use),
        record: {
          exercise,
          range: `${range[0]} to ${range[range.length - 1]}`,
          bob_list: [...plan.users],
          address_book: [...plan.contacts],
          returned: [...answer],
          points_sent: use.points,
          protocol_runs: use.runs,
          found: [...result.found],
          not_on_list: [...result.notOnList],
          missing: [...result.missing],
          no_false_numbers: result.noFalse,
          complete: result.complete,
        },
      };
    },
  });
}
