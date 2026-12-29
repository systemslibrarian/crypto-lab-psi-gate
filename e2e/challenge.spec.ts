import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const program = (path: string): string =>
  readFileSync(new URL(`../python/${path}`, import.meta.url), 'utf8');

/* ---------- This lab ---------- */

const LAB = {
  kind: 'Recover',
  level: 'Advanced',
  kit: 'psi-gate-python-kit.zip',
  reading: '#further-reading',
  readingItems: 4,
  define: 'def recover(oracle) -> list[str]:',
  /** Programs that break a rule of the game, and words the error must contain. */
  misuse: [
    { body: 'return oracle.info("contacts")["contacts"]', says: /info\(\) with nothing between the parentheses/ },
    { body: 'return oracle.hash_to_group("555-0100")', says: /takes one list of texts/ },
    { body: 'return oracle.multiply(oracle.random_scalar(), [bytes(32)])', says: /point 0 is not a valid ristretto255 point/ },
    { body: 'return oracle.bob_round2(oracle.hash_to_group(oracle.info()["contacts"] * 5))', says: /1 to 20 points in one call, but you sent 25/ },
    { body: 'p = oracle.hash_to_group(["555-0100"]); [oracle.bob_round2(p * 20) for _ in range(3)]; return []', says: /allows 50 queries in total/ },
    { body: 'return [oracle.info() for _ in range(33)][0]["contacts"]', says: /at most 32 calls to its public helper oracles/ },
    { body: 'return "555-0101"', says: /You returned one text\. Put the numbers in a list/ },
    { body: 'return [n.encode() for n in oracle.info()["contacts"]]', says: /Item 0 of your list is bytes\. Return each number as text \(str\): add \.decode\(\)/ },
    { body: 'return ["555-0150"]', says: /555-0150, is outside this game's range, 555-0100 to 555-0149/ },
    { body: 'return ["555-0101", "555-0101"]', says: /555-0101 appears twice in your list/ },
  ],
};

/** The control is the solution with the address book in place of the range: it learns only 2 of the 6 numbers. */
const EXERCISES = [
  {
    id: 'psi-small-range',
    starter: program('starters/small_range.py'),
    solution: program('solutions/small_range.py'),
    control: program('solutions/small_range.py').replace(
      'numbers = [f"555-{n:04d}" for n in range(first, last + 1)]',
      'numbers = info["contacts"]',
    ),
    controlSays: 'Some numbers are missing',
  },
];

/** The exercise in which the worked program is meant to lose: 50 points test only 50 of 500 numbers. */
const LARGE = {
  id: 'psi-large-range',
  starter: program('starters/large_range.py'),
  solution: program('solutions/large_range.py'),
};

test.describe('Python Challenge in this lab', () => {
  test.describe.configure({ timeout: 300_000 });

  test('with 500 possible numbers the same attack finds about a tenth of the list and never all of it', async ({ page }) => {
    expect(EXERCISES[0]!.control).not.toBe(EXERCISES[0]!.solution);
    await page.goto('./#challenge');
    await page.locator('#student-exercise').selectOption(LARGE.id);
    await expect(page.locator('#student-code')).toHaveValue(LARGE.starter);
    expect(LARGE.starter).toContain(LAB.define);
    expect(await wins(page, LARGE.starter)).toBe(0);
    // One game is won only when all 6 numbers lie among the 50 tested ones: C(50, 6) / C(500, 6), about
    // 7.5e-7. Ten games all lose except with probability below 1e-5.
    expect(await wins(page, LARGE.solution)).toBe(0);
    await expect(page.locator('#student-trial')).toContainText('can test at most 10% of them');
    await page.locator('#student-worked summary').click();
    await expect(page.locator('#student-worked-code')).toHaveText(LARGE.solution);
  });

  test('the quick reference says that recover returns text, and the policy note stands under the editor', async ({ page }) => {
    await page.goto('./#challenge');
    const reference = page.locator('#student-python-reference');
    await reference.locator('summary').click();
    await expect(reference.locator('li').first()).toContainText('recover(oracle) -> list[str] returns Bob\'s numbers as a list of text');
    await expect(reference).not.toContainText('returns bytes');
    await expect(reference).not.toContainText('byte format on the card');
    const note = page.locator('#student-runtime-help + #student-policy-note');
    await expect(note).toContainText("Before this Challenge, this page's security policy (the rules for what the browser may run here) was stricter");
    await expect(note).toContainText('Now it also runs WebAssembly and scripts that the page makes while it runs');
    await expect(note).toContainText('A script written inside the page still runs only if the policy lists it.');
    await expect(note).toContainText('It still forbids requests to any other site, and it still forbids eval');
  });

  test('the Challenge is the last tab: keys reach it, it sets #challenge, and a program survives a change of tab', async ({ page }) => {
    await page.goto('.');
    const challengeTab = page.locator('#tab-challenge');
    // The strip numbers each tab in an aria-hidden span, so the tab reads "07 Challenge" and is named "Challenge".
    await expect(page.locator('[role="tab"]').last()).toHaveText('07 Challenge');
    await expect(page.locator('[role="tab"]').last()).toHaveAccessibleName('Challenge');
    await expect(challengeTab).toHaveAttribute('aria-controls', 'panel-challenge');
    await expect(page.locator('#panel-challenge')).toHaveAttribute('aria-labelledby', 'tab-challenge');
    await expect(page.locator('#panel-challenge')).toBeHidden();

    await page.locator('#tab-1').focus();
    await page.keyboard.press('End');
    await expect(challengeTab).toHaveAttribute('aria-selected', 'true');
    await expect(challengeTab).toBeFocused();
    await expect(page).toHaveURL(/#challenge$/);
    await expect(page.locator('#challenge h2').first()).toHaveText('Challenge');
    await page.locator('#student-code').fill(`${EXERCISES[0]!.solution}\n# my own change\n`);

    await page.keyboard.press('Home');
    await page.locator('#tab-1').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(challengeTab).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#tab-1')).toHaveAttribute('aria-selected', 'true');
    await expect(page).not.toHaveURL(/#/);
    await expect(page.locator('#panel-challenge')).toBeHidden();

    await page.locator('#tab-6').click();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(/#challenge$/);
    await expect(page.locator('#student-code')).toHaveValue(`${EXERCISES[0]!.solution}\n# my own change\n`);
    await expect(page.locator('#challenge .experiment-header')).toHaveCount(1);
  });

  test('a direct link and a share link land on the panel, below the page header', async ({ page, context }) => {
    const expectLanding = async (opened: Page): Promise<void> => {
      const space = () => opened.evaluate(() =>
        document.querySelector('#challenge')!.getBoundingClientRect().top
          - document.querySelector('.cl-topbar')!.getBoundingClientRect().bottom);
      await expect.poll(space).toBeLessThan(60);
      expect(await space()).toBeGreaterThanOrEqual(0);
    };
    await page.goto('./#challenge');
    await expect(page.locator('#tab-challenge')).toHaveAttribute('aria-selected', 'true');
    await expectLanding(page);
    await page.locator('#student-share').click();
    const shared = await context.newPage();
    await shared.goto(await page.locator('#student-share-link').inputValue());
    await expect(shared).toHaveURL(/#share=/);
    await expect(shared.locator('#tab-challenge')).toHaveAttribute('aria-selected', 'true');
    await expectLanding(shared);
  });
});

/* ---------- The same in every lab ---------- */

const FIRST = EXERCISES[0]!;
const RUNTIME = { timeout: 120_000 };

/** Start a run and wait for that run, not an earlier one, to finish. */
async function run(page: Page, source: string, trials = 10): Promise<string> {
  const state = page.locator('#student-state');
  const previous = await state.getAttribute('data-run-id');
  await page.locator('#student-code').fill(source);
  await page.locator('#student-trials').fill(String(trials));
  await page.locator('#student-run').click();
  await expect(state).not.toHaveAttribute('data-run-id', previous ?? '', RUNTIME);
  await expect(state).toHaveAttribute('data-state', /^(complete|error)$/, RUNTIME);
  return (await state.getAttribute('data-state'))!;
}

async function wins(page: Page, source: string, trials = 10): Promise<number> {
  const state = await run(page, source, trials);
  expect(state, await page.locator('#student-state').innerText()).toBe('complete');
  await expect(page.locator('#student-completed')).toHaveText(String(trials));
  return Number(await page.locator('#student-wins').textContent());
}

async function expectError(page: Page, source: string, says: string | RegExp): Promise<void> {
  expect(await run(page, source)).toBe('error');
  await expect(page.locator('#student-state')).toContainText(says);
  await expect(page.locator('#student-wins')).toHaveText('0');
}

test.describe('Python Challenge', () => {
  test.describe.configure({ timeout: 180_000 });

  test('the panel has the shared layout and loads no Python before the first run', async ({ page }) => {
    const runtimeRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/pyodide/')) runtimeRequests.push(request.url());
    });
    await page.goto('.');
    await expect(page.locator('.cl-hero + .challenge-callout a')).toHaveText(
      '🎯 Challenge — write your own attack in Python and measure it →',
    );
    await page.locator('.challenge-callout a').click();
    await expect(page).toHaveURL(/#challenge$/);
    await expect(page.locator('#challenge h2').first()).toHaveText('Challenge');
    await expect(page.locator('#challenge h2').first()).toBeInViewport();
    await expect(page.locator('.challenge-kind')).toHaveText(LAB.kind);
    await expect(page.locator('.challenge-level')).toHaveText(LAB.level);
    // The panel stands after every exhibit and before the page's footer and its reading list.
    expect(await page.evaluate((reading) => {
      const panel = document.querySelector('#challenge')!;
      const before = (selector: string) =>
        Boolean(panel.compareDocumentPosition(document.querySelector(selector)!) & Node.DOCUMENT_POSITION_FOLLOWING);
      return { count: document.querySelectorAll('#challenge').length, footer: before('footer'), reading: before(reading) };
    }, LAB.reading)).toEqual({ count: 1, footer: true, reading: true });
    // The reading list keeps every entry that it had. Later additions are welcome.
    expect(await page.locator(`${LAB.reading} li`).count()).toBeGreaterThanOrEqual(LAB.readingItems);
    await expect(page.locator('#challenge')).toHaveAttribute('data-runner-release', '2026.12.28.1');
    await expect(page.locator('#challenge')).toHaveAttribute('data-pyodide-version', '314.0.8');
    expect(
      await page.locator('[data-challenge-part]').evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.challengePart),
      ),
    ).toEqual(['title', 'goal', 'intro', 'reference', 'editor', 'execution', 'results', 'solution', 'share', 'kit']);

    for (const exercise of EXERCISES) {
      if (EXERCISES.length > 1) await page.locator('#student-exercise').selectOption(exercise.id);
      await expect(page.locator('#student-code')).toHaveValue(exercise.starter);
      expect(exercise.starter).toContain(LAB.define);
    }
    const kit = page.locator('#student-python-kit a');
    await expect(kit).toHaveAttribute('href', LAB.kit);
    const file = await page.request.get(new URL(LAB.kit, page.url()).href);
    expect(file.status()).toBe(200);
    expect((await file.body()).subarray(0, 2).toString()).toBe('PK');
    expect(runtimeRequests).toEqual([]);
  });

  test('earlier Challenge links open the same panel', async ({ page }) => {
    for (const anchor of ['student-adversary', 'attack-challenge']) {
      await page.goto(`./#${anchor}`);
      await expect(page).toHaveURL(/#challenge$/);
      await expect(page.locator('#challenge h2').first()).toBeInViewport();
    }
    await page.evaluate(() => { location.hash = '#attack-challenge'; });
    await expect(page).toHaveURL(/#challenge$/);
  });

  for (const exercise of EXERCISES) {
    test(`${exercise.id}: the solution wins every game, the starter and the control win none`, async ({ page }) => {
      await page.goto('./#challenge');
      if (EXERCISES.length > 1) await page.locator('#student-exercise').selectOption(exercise.id);
      expect(await wins(page, exercise.starter)).toBe(0);
      expect(await wins(page, exercise.control)).toBe(0);
      await expect(page.locator('#student-trial')).toContainText(exercise.controlSays);
      expect(await wins(page, exercise.solution)).toBe(10);
      await expect(page.locator('#student-success')).toHaveText(/100/);

      // The solution on the page is the program that was just measured.
      await page.locator('#student-worked summary').click();
      await expect(page.locator('#student-worked-code')).toHaveText(exercise.solution);
      await page.locator('#student-load-worked').click();
      await expect(page.locator('#student-code')).toHaveValue(exercise.solution);
    });
  }

  test('a result stays until the program really changes, and every run is new', async ({ page }) => {
    await page.goto('./#challenge');
    const state = page.locator('#student-state');
    expect(await wins(page, FIRST.solution)).toBe(10);
    const first = (await state.getAttribute('data-run-id'))!;
    await page.locator('#student-code').dispatchEvent('input');
    await page.locator('#student-trials').dispatchEvent('input');
    await expect(state).toHaveAttribute('data-state', 'complete');
    await expect(state).toHaveAttribute('data-run-id', first);

    await page.locator('#student-code').fill(`${FIRST.solution}\n# a real change\n`);
    await expect(state).toHaveAttribute('data-state', 'retired');
    await expect(state).toContainText('Run again');

    await page.locator('#student-run').click();
    await expect(state).not.toHaveAttribute('data-run-id', first);
    const second = (await state.getAttribute('data-run-id'))!;
    await page.locator('#student-run').dispatchEvent('click');
    await expect(state).toHaveAttribute('data-state', 'complete', RUNTIME);
    await expect(state).toHaveAttribute('data-run-id', second);
  });

  test('breaking a rule of the game is an error, never a win, and the next run is clean', async ({ page }) => {
    await page.goto('./#challenge');
    for (const { body, says } of LAB.misuse) {
      await expectError(page, `${LAB.define}\n    ${body}\n`, says);
    }
    expect(await wins(page, FIRST.solution)).toBe(10);
  });

  test('exceptions, missing answers and endless loops are named, and the next run is clean', async ({ page }) => {
    await page.goto('./#challenge');
    await expectError(page, `${LAB.define}\n    raise RuntimeError("student marker")\n`, 'student marker');
    await expectError(page, `${LAB.define}\n    pass\n`, 'finished without returning anything');
    await expectError(page, `${LAB.define}\n    while True:\n        pass\n`, 'exceeded its 4000 ms time limit');
    expect(await wins(page, FIRST.solution)).toBe(10);
  });

  test('when Python cannot load, the page says so and still offers the kit', async ({ page }) => {
    await page.route('**/pyodide/**', (route) => route.abort());
    await page.goto('./#challenge');
    await expectError(page, FIRST.solution, 'Python could not be loaded');
    await expect(page.locator('#student-python-kit a')).toBeVisible();
  });

  test('shared links carry the program without running it, and bad links are refused', async ({ page, context }) => {
    await page.goto('./#challenge');
    await page.locator('#student-code').fill(FIRST.control);
    await page.locator('#student-share').click();
    const link = await page.locator('#student-share-link').evaluate((node) =>
      (node as HTMLInputElement).value || (node as HTMLAnchorElement).href || node.textContent || '',
    );
    expect(link).toContain('#share=');

    await page.locator('#student-code').fill(`# ${'x'.repeat(9000)}\n${FIRST.control}`);
    await page.locator('#student-share').click();
    await expect(page.locator('#student-share-status')).toContainText('too long to share as a link');
    await expect(page.locator('#student-share-link')).toBeHidden();

    for (const [url, opened] of [[link, true], [`${page.url().split('#')[0]}#share=not-really-base64!!`, false]] as const) {
      const other = await context.newPage();
      const requested: string[] = [];
      other.on('request', (request) => requested.push(request.url()));
      await other.goto(url);
      if (opened) await expect(other.locator('#student-code')).toHaveValue(FIRST.control);
      else await expect(other.locator('#student-share-status')).toContainText('damaged');
      await expect(other.locator('#student-completed')).toHaveText('0');
      expect(requested.some((request) => request.includes('/pyodide/'))).toBe(false);
      await other.close();
    }
  });

  for (const [name, width] of [['desktop', 1280], ['phone', 380], ['small phone', 320]] as const) {
    test(`the finished panel passes axe and fits a ${name} screen`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('./#challenge');
      expect(await wins(page, FIRST.solution)).toBe(10);
      await page.locator('#student-worked summary').click();
      const results = await new AxeBuilder({ page }).include('#challenge').include(LAB.reading).analyze();
      expect(results.violations).toEqual([]);
      const tooWide = await page.locator(`#challenge, ${LAB.reading}`).evaluateAll((nodes) =>
        nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.id),
      );
      expect(tooWide).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }
});
