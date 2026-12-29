import 'crypto-lab-hidden-bit/experiments/style.css';
import {
  mountStudentWorkspace,
  type StudentExercise,
  type StudentWorkspace,
} from 'crypto-lab-hidden-bit/experiments';

import largeRangeSolution from '../python/solutions/large_range.py?raw';
import smallRangeSolution from '../python/solutions/small_range.py?raw';
import largeRangeStarter from '../python/starters/large_range.py?raw';
import smallRangeStarter from '../python/starters/small_range.py?raw';
import {
  BATCH_LIMIT,
  BUDGET,
  CONTACTS,
  HELPER_CALLS,
  REQUEST_LIMIT,
  SERVER_USERS,
  SHARED_CONTACTS,
  createDictionaryChallenge,
  rangeOf,
} from './challenge/dictionary-attack.js';

/** The shared panel can also run JavaScript. This lab offers Python only, so this is never shown. */
const UNUSED_JAVASCRIPT = 'async function attack() { return []; }';

const SMALL = rangeOf('small-range');
const LARGE = rangeOf('large-range');

const RECOVERY_SUCCESS = `Success is the share of fresh games you won. A game counts as won only when your list holds every number on Bob's list and no other number. The result is about this lab's toy contact app with invented numbers.`;

const INPUT_HINT = 'Return a list of numbers as text, for example ["555-0103", "555-0127"]. Name each number once. The order does not matter.';

const API_HINT =
  'def recover(oracle) -> list[str]. oracle.info() gives the range ("first" and "last"), your address book ("contacts") and the limits ("request_limit", "budget"). ' +
  'oracle.hash_to_group(texts) gives the point H(x) of each text. oracle.random_scalar() gives a new secret alpha as 32 bytes. ' +
  'oracle.multiply(alpha, points) multiplies each point by alpha. oracle.bob_round2(points) is one run of Round 2: it returns {"Y": [...], "Z": [...]}.';

const CONSTRUCTION =
  `The lab's three-round DH-PSI protocol on ristretto255. Every number x becomes a point H(x) of the group. You are Alice: you pick a secret α (alpha in your program) and send X_i = α·H(a_i). Bob answers Y_i = β·X_i in the same order, and Z_j = β·H(b_j) for his own list in a shuffled order. Bob draws a new secret β in every run. You compute W_j = α·Z_j: a_i is on Bob's list exactly when Y_i is one of the W_j.`;

const BUDGET_TEXT =
  `Bob answers at most ${REQUEST_LIMIT} points in one run of bob_round2 and ${BUDGET} points in one game. The helpers info, hash_to_group, random_scalar and multiply are free, up to ${HELPER_CALLS} calls in one game and ${BATCH_LIMIT} items in one call.`;

const READING = [
  { href: 'https://doi.org/10.17487/RFC9380', label: 'RFC 9380, Appendix B: hash_to_ristretto255, the H(x) of this game' },
  { href: 'https://doi.org/10.17487/RFC9496', label: 'RFC 9496, section 4: the ristretto255 group' },
];

const NOTES = ['Bob never sees which numbers you blinded. He sees only points.'];

export const smallRange: StudentExercise<string[]> = {
  id: 'psi-small-range',
  label: `Learn Bob's whole list: ${SMALL.length} possible numbers`,
  description: `Every user of the app has a number from ${SMALL[0]} to ${SMALL[SMALL.length - 1]}. That is only ${SMALL.length} numbers, and Bob answers ${BUDGET} points in one game.`,
  inputHint: INPUT_HINT,
  apiHint: API_HINT,
  metric: { kind: 'recovery', explanation: RECOVERY_SUCCESS },
  card: {
    construction: CONSTRUCTION,
    game: `Bob's list holds ${SERVER_USERS} numbers from ${SMALL[0]} to ${SMALL[SMALL.length - 1]}. Your address book holds ${CONTACTS} numbers, and ${SHARED_CONTACTS} of them are on Bob's list. Return Bob's whole list.`,
    budget: BUDGET_TEXT,
    predict: `Before you run anything, decide how many of Bob's ${SERVER_USERS} numbers an honest Alice learns, and how often a dishonest Alice can learn all of them.`,
    notes: NOTES,
    links: READING,
  },
  starter: UNUSED_JAVASCRIPT,
  python: { starter: smallRangeStarter, apiHint: API_HINT },
  worked: {
    source: UNUSED_JAVASCRIPT,
    pythonSource: smallRangeSolution,
    title: 'Put the whole range into your set',
    prediction: 'Every fresh game is won: 100% success.',
    explanation:
      `The program lists all ${SMALL.length} possible numbers and runs the protocol three times, with 20, 20 and 10 numbers. Each run is a normal run of the protocol, so Bob answers it. Inside one run, a number is on Bob's list exactly when its Y value equals one of the W values. Every run has its own β, so the program compares values only inside the same run. With the whole range in your set, the intersection is Bob's whole list. DH-PSI hides only the numbers that you do not ask about, and here you can ask about all of them. A real service needs a limit for each user, and the second exercise shows when such a limit helps.`,
  },
  createGame: () => createDictionaryChallenge('small-range'),
};

export const largeRange: StudentExercise<string[]> = {
  id: 'psi-large-range',
  label: `The same attack with ${LARGE.length} possible numbers`,
  description: `Now every user has a number from ${LARGE[0]} to ${LARGE[LARGE.length - 1]}. That is ${LARGE.length} numbers, and Bob still answers only ${BUDGET} points in one game.`,
  inputHint: INPUT_HINT,
  apiHint: API_HINT,
  metric: { kind: 'recovery', explanation: RECOVERY_SUCCESS },
  card: {
    construction: CONSTRUCTION,
    game: `Bob's list holds ${SERVER_USERS} numbers from ${LARGE[0]} to ${LARGE[LARGE.length - 1]}. Your address book holds ${CONTACTS} numbers, and ${SHARED_CONTACTS} of them are on Bob's list. Return Bob's whole list.`,
    budget: BUDGET_TEXT,
    predict: `Before you run anything, work out what share of the range ${BUDGET} points can test, how many of Bob's ${SERVER_USERS} numbers you expect to find, and how often you find all of them.`,
    notes: NOTES,
    links: READING,
  },
  starter: UNUSED_JAVASCRIPT,
  python: { starter: largeRangeStarter, apiHint: API_HINT },
  worked: {
    source: UNUSED_JAVASCRIPT,
    pythonSource: largeRangeSolution,
    title: 'The budget covers only 10% of the range',
    prediction: 'About 1 game in 1.3 million is won: in practice 0%. On average the program finds 0.6 of Bob\'s numbers in one game.',
    explanation:
      `The same program tests the first ${BUDGET} of the ${LARGE.length} numbers. Each number on Bob's list is among them with probability 1/10, so all ${SERVER_USERS} are there with probability C(50, 6) / C(500, 6), about 1 in 1.3 million. No program can do much better, because one point tests one number. The protocol did not change. Only the size of the range compared with the budget changed. A limit on queries for each user stops this attack only when the range of possible values is much larger than the limit.`,
  },
  createGame: () => createDictionaryChallenge('large-range'),
};

/** The shared quick reference says that recover() returns bytes. Here it returns a list of text. */
const QUICK_REFERENCE =
  'Follow the starter\'s entry point: <code>recover(oracle) -&gt; list[str]</code> returns Bob\'s numbers as a list of text, for example <code>["555-0103", "555-0127"]</code>. Points and scalars arrive as bytes: compare them with <code>==</code>.';

/** The page's security policy changed for this Challenge. The students are told here, under the editor. */
export const POLICY_NOTE =
  "Before this Challenge, this page's security policy (the rules for what the browser may run here) was stricter: it ran only the page's own script files and two small scripts that it listed in advance. Now it also runs WebAssembly and scripts that the page makes while it runs, so that your Python can run here. A script written inside the page still runs only if the policy lists it. It still forbids requests to any other site, and it still forbids eval (running a text as JavaScript code).";

export function mountPsiGateChallenge(panel: HTMLElement): StudentWorkspace {
  panel.classList.add('student-workspace');
  return mountStudentWorkspace(panel, {
    exercises: [smallRange, largeRange],
    kind: 'Recover',
    level: 'Advanced',
    heading: 'Challenge',
    kicker: 'STUDENT-WRITTEN PYTHON',
    goal: "Learn every number on Bob's list, not only the numbers in your own address book.",
    intro:
      "Exhibit 4 showed a dictionary attack on a small domain. Now you write it yourself in Python and measure how often it works. Your program plays Alice in the lab's own three-round protocol, and it may put any numbers it likes into its set. Bob cannot tell them from a real address book, so when every possible number fits into the budget, the intersection is Bob's whole list.",
    rules:
      `Every game gives Bob a new list of ${SERVER_USERS} invented phone numbers and gives you a new address book of ${CONTACTS} numbers. Bob answers at most ${REQUEST_LIMIT} points in one run of the protocol and ${BUDGET} points in one game, and every run uses a new secret β. You win a game when your list holds every number on Bob's list and no other number. An exception, a wrong return type, a broken limit or a timeout stops the run as an error. It is never counted as a win.`,
    runtimeHint:
      'Every game starts your program again from the beginning, with a new list for Bob. Your Python runs inside this page, in a separate worker. A program that needs more than 4 seconds is stopped, and the next run starts clean.',
    traceHint:
      "This shows each call that your program made and what came back. Bob's list and his secret β never reach your program.",
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        `Write down how many of Bob's ${SERVER_USERS} numbers an honest Alice learns with her own address book.`,
        'Run the starter. It runs Rounds 1 and 2 with your address book. Finish Round 3 and check that you find the numbers that your address book shares with Bob.',
        "Change the program so that it learns Bob's whole list in the first exercise. Explain why Bob cannot notice.",
        'Run the same program in the second exercise. Compare the result with the share of the range that 50 points can test.',
        'Name one change to the service that stops this attack, and one change that does not.',
      ],
      handIn: 'Hand in your program, the exported results of both exercises and your answers to steps 3 and 5.',
    },
    defaultTrials: 10,
    maxTrials: 20,
    pythonKit: { href: 'psi-gate-python-kit.zip', label: 'Download the Python kit' },
    exportFilename: 'psi-gate-challenge.json',
    onMount: (mounted) => {
      for (const item of mounted.querySelectorAll('#student-python-reference li')) {
        const text = item.textContent ?? '';
        if (text.includes('returns bytes')) item.innerHTML = QUICK_REFERENCE;
        else if (text.includes('byte format on the card')) item.remove();
      }
      const runtime = mounted.querySelector('#student-runtime-help');
      if (runtime && !mounted.querySelector('#student-policy-note')) {
        const note = document.createElement('p');
        note.id = 'student-policy-note';
        note.className = 'field-hint';
        note.textContent = POLICY_NOTE;
        runtime.after(note);
      }
    },
  });
}
