/**
 * Plays each of the six tests through the real UI with the voice/audio fakes and the fake clock,
 * answering in a controlled way so the expected score is known in advance.
 */
import { CLNT_MANIFEST, type TestMode, type TestType } from '@esclerosismedicion/shared';
import { type App, expect, normalize } from './fixtures.js';

/** From the instructions page to the running test (countdown skipped). */
export async function startTest(app: App, type: TestType, mode: TestMode): Promise<void> {
  await app.page.goto(`/patient/tests/${type}/info`);
  await expect(app.heading()).toBeVisible();
  await app.control(mode === 'trial' ? 'Hacer una prueba' : 'Empezar test').click();
  await app.page.waitForURL(`**/patient/tests/${type}/run?mode=${mode}`);
  await expect(app.view().locator('em-countdown')).toBeVisible();
  await app.fastForward(3_200);
  await expect(app.view().locator(`em-${type}-test`)).toBeVisible();
}

/** The «Resultado del test» card: the score line and the whole text. */
export async function testResult(app: App): Promise<{ score: string; text: string }> {
  const card = app.view().locator('.result');
  await expect(card).toBeVisible({ timeout: 20_000 });
  return {
    score: normalize(
      await card
        .locator('.score')
        .innerText()
        .catch(() => ''),
    ),
    text: normalize(await card.innerText()),
  };
}

/**
 * Waits until a test moves to its next item (or ends). The progress text is read without
 * waiting: when the test ends, it disappears before the component, and waiting for it would
 * outlast the poll.
 */
async function nextItem(app: App, type: TestType, progress: string, before: string): Promise<void> {
  await expect
    .poll(async () => {
      if ((await app.view().locator(`em-${type}-test`).count()) === 0) return true;
      const now = await app
        .view()
        .locator(progress)
        .innerText({ timeout: 1_000 })
        .catch(() => null);
      return now !== before;
    })
    .toBe(true);
}

// --- JLO --------------------------------------------------------------------------------------

/**
 * Marks the right lines (read from the red fragments: each one has its line's orientation), or two
 * wrong ones in the first `wrongItems` items. Returns the expected score (2 per right item).
 */
export async function solveJlo(app: App, { wrongItems = 0 } = {}): Promise<number> {
  let item = 0;
  let expected = 0;
  while ((await app.view().locator('em-jlo-test').count()) > 0) {
    const correct = await app
      .view()
      .locator('svg.fragments line.fragment')
      .evaluateAll((fragments) =>
        fragments.map((fragment) => {
          const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((a) =>
            Number(fragment.getAttribute(a)),
          ) as [number, number, number, number];
          const degrees = (Math.atan2(y1 - y2, x2 - x1) * 180) / Math.PI;
          // Line 1 is at 180°, line 11 at 0°, 18° apart.
          return Math.round((180 - degrees) / 18) + 1;
        }),
      );
    expect(new Set(correct).size).toBe(2);
    const lines =
      item < wrongItems
        ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].filter((line) => !correct.includes(line)).slice(0, 2)
        : correct;
    if (item >= wrongItems) expected += 2;
    for (const line of lines) {
      await app
        .view()
        .getByRole('checkbox', { name: `Línea ${line}`, exact: true })
        .click();
    }
    const counter = await app.view().locator('.counter').innerText();
    await app.view().getByRole('button', { name: 'CONTINUAR' }).click();
    await nextItem(app, 'jlo', '.counter', counter);
    item++;
  }
  return expected;
}

// --- SDMT -------------------------------------------------------------------------------------

/** Fills `correct` cells with the key's number and then `wrong` cells with another digit. */
export async function solveSdmt(
  app: App,
  { correct, wrong = 0, seconds }: { correct: number; wrong?: number; seconds: number },
): Promise<number> {
  const key = new Map(
    await app
      .view()
      .locator('.key-cell')
      .evaluateAll((cells) =>
        cells.map(
          (cell) =>
            [
              cell.querySelector('img')?.getAttribute('src') ?? '',
              Number(cell.querySelector('.key-number')?.textContent),
            ] as const,
        ),
      ),
  );
  const symbols = await app
    .view()
    .locator('.symbol-cell img')
    .evaluateAll((images) => images.map((image) => image.getAttribute('src') ?? ''));
  for (let i = 0; i < correct + wrong; i++) {
    const right = key.get(symbols[i] ?? '') ?? 1;
    const value = i < correct ? right : (right % 9) + 1;
    await app.view().locator('button.answer-cell.next').click();
    await app
      .view()
      .locator('.keypad .key-button', { hasText: new RegExp(`^\\s*${value}\\s*$`) })
      .click();
    await expect(app.view().locator('.keypad')).toHaveCount(0);
  }
  await app.fastForward(seconds * 1000 + 1_000);
  return correct;
}

// --- PASAT ------------------------------------------------------------------------------------

/**
 * Presses the sum of the last two digits heard (the audio fake records them), or a wrong sum in
 * the first `wrong` items. Returns the expected number of correct sums.
 */
export async function solvePasat(
  app: App,
  { sums, wrong = 0 }: { sums: number; wrong?: number },
): Promise<number> {
  const heard = (): Promise<number[]> => app.page.evaluate(() => window.__emAudio?.digits ?? []);
  for (let i = 0; i < sums; i++) {
    // The fake clock also runs in real time, so advance in small steps until the next digit
    // sounds and answer right away: the delay never adds up to a missed item.
    let digits = await heard();
    while (digits.length < i + 2) {
      await app.fastForward(250);
      digits = await heard();
    }
    expect(digits).toHaveLength(i + 2);
    const sum = (digits.at(-1) ?? 0) + (digits.at(-2) ?? 0);
    const answer = i < wrong ? (sum === 18 ? 17 : sum + 1) : sum;
    await app
      .view()
      .locator('.matrix button.sum', { hasText: new RegExp(`^\\s*${answer}\\s*$`) })
      .click();
  }
  await app.fastForward(5_500);
  return sums - wrong;
}

// --- BVMT-R -----------------------------------------------------------------------------------

/** Waits out the 10 s of memorising, draws a stroke in each box and sends the answer. */
export async function drawBvmt(app: App): Promise<void> {
  await app.fastForward(10_500);
  const canvases = app.view().locator('canvas');
  await expect(canvases).toHaveCount(6);
  for (let c = 0; c < 6; c++) {
    const box = await canvases.nth(c).boundingBox();
    if (!box) throw new Error('Canvas without layout');
    await app.page.mouse.move(box.x + 30, box.y + 30);
    await app.page.mouse.down();
    await app.page.mouse.move(box.x + box.width - 30, box.y + box.height / 2, { steps: 6 });
    await app.page.mouse.move(box.x + 40, box.y + box.height - 30, { steps: 6 });
    await app.page.mouse.up();
  }
  await app.view().getByRole('button', { name: 'Enviar respuesta' }).click();
  await app.alertButton('Continuar').click();
}

// --- COWAT ------------------------------------------------------------------------------------

/** Says the given words for each category shown (keyed by its on-screen title). */
export async function sayCowat(
  app: App,
  words: Record<string, string>,
  { seconds }: { seconds: number },
): Promise<void> {
  while ((await app.view().locator('em-cowat-test').count()) > 0) {
    const category = normalize(await app.view().locator('.category').innerText());
    const text = words[category];
    if (text === undefined) throw new Error(`No words for category «${category}»`);
    await app.page.evaluate((spoken) => window.__emFakeSpeech?.say(spoken), text);
    await expect(app.view().locator('.words')).toContainText(text.split(' ')[0] ?? '');
    await app.fastForward(seconds * 1000 + 1_000);
    // The recogniser gets time to deliver what is still pending before the next category.
    await app.fastForward(2_000);
  }
}

// --- CLNT-II ----------------------------------------------------------------------------------

const CLNT_ANSWERS = new Map(
  [...CLNT_MANIFEST.items, ...CLNT_MANIFEST.trialItems].map((item) => [item.image, item.answer]),
);

/** Names each image (or says «no lo sé» in the first `wrong` ones). Returns the expected score. */
export async function solveClnt(app: App, { wrong = 0 } = {}): Promise<number> {
  let n = 0;
  while ((await app.view().locator('em-clnt-test').count()) > 0) {
    const image = (await app.view().locator('img.stimulus').getAttribute('src')) ?? '';
    const answer = CLNT_ANSWERS.get(image);
    if (!answer) throw new Error(`Unknown CLNT image ${image}`);
    const progress = await app.view().locator('.progress').innerText();
    await app.view().locator('ion-button.respond').click();
    await app.page.waitForFunction(() => window.__emFakeSpeech?.isListening() === true);
    await app.page.evaluate(
      (spoken) => window.__emFakeSpeech?.say(spoken),
      n < wrong ? 'no lo sé' : `es ${answer}`,
    );
    await app.fastForward(1_600);
    await nextItem(app, 'clnt', '.progress', progress);
    n++;
  }
  return n - wrong;
}
