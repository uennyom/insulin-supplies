import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SETTINGS,
  EMPTY_DOSES,
  appliedStock,
  calculatePeriods,
  formatUnits,
  getDoseError,
  getSettingError,
  parseWeeklyDosePrefix,
  stripDoseLeadingZeros,
} from './calculation.mjs';

test('rounds up CGM counts by product and excludes regular testing supplies', () => {
  const days = [10, 11, 14, 15, 28, 30];
  const doses = { ...EMPTY_DOSES, basal: '5' };
  for (const [cgm, expected] of [
    ['libre', [1n, 1n, 1n, 2n, 2n, 3n]],
    ['g7', [1n, 2n, 2n, 2n, 3n, 3n]],
  ]) {
    const rows = calculatePeriods(doses, false, { ...DEFAULT_SETTINGS, cgm }, days);
    assert.deepEqual(rows.map(({ cgmSensors }) => cgmSensors), expected);
    for (const row of rows) {
      assert.deepEqual([row.checks, row.sensorBoxes, row.lancetBoxes], [0n, 0n, 0n]);
      assert.equal(row.swabs, BigInt(row.days));
    }
  }
  const [manual] = calculatePeriods(doses, false, DEFAULT_SETTINGS, [30]);
  assert.deepEqual([manual.cgmSensors, manual.checks, manual.lancetBoxes, manual.swabs], [0n, 60n, 2n, 90n]);
});

test('uses at most as many stock packages as required for the selected period', () => {
  assert.equal(appliedStock(1n, 2n), 1n);
  assert.equal(appliedStock(2n, 2n), 2n);
  assert.equal(appliedStock(4n, 2n), 2n);
  assert.equal(appliedStock(4n, 0n), 0n);
});

test('matches MAIN at weeks 1, 4 and 13 with the original settings and zero insulin', () => {
  const rows = calculatePeriods(EMPTY_DOSES, false, DEFAULT_SETTINGS);
  assert.equal(rows.length, 13);
  for (const [index, days, checks, boxes] of [[0, 7, 14n, 1n], [3, 28, 56n, 2n], [12, 91, 182n, 7n]]) {
    const row = rows[index];
    assert.equal(row.days, days);
    assert.equal(row.checks, checks);
    assert.equal(row.sensorBoxes, boxes);
    assert.equal(row.lancetBoxes, boxes);
    assert.equal(row.bolusPens + row.basalPens + row.weeklyPens + row.needles, 0n);
  }
});

test('applies the original daily, weekly, XR and packaging formulas', () => {
  const doses = { morning: '８', noon: '４．５', evening: '', basal: '29', weekly: '70' };
  const settings = { monthlyChecks: '20', sensorPack: '17', lancetPack: '20', needlePack: '44' };
  const regular = calculatePeriods(doses, false, settings)[3];
  const xr = calculatePeriods(doses, true, settings)[3];
  assert.equal(formatUnits(regular.bolusUnits, regular.scale), '462');
  assert.equal(formatUnits(regular.basalUnits, regular.scale), '868');
  assert.equal(formatUnits(xr.basalUnits, xr.scale), '896');
  assert.equal(formatUnits(xr.weeklyUnits, xr.scale), '320');
  assert.deepEqual(
    [regular.basalPens, xr.bolusPens, xr.basalPens, xr.weeklyPens, xr.needles, xr.needleBoxes,
      xr.checks, xr.sensorBoxes, xr.lancetBoxes],
    [3n, 2n, 2n, 1n, 88n, 2n, 19n, 2n, 1n],
  );
});

test('keeps decimal totals and an exact 700-unit package boundary', () => {
  const doses = { morning: '100.1', noon: '100.2', evening: '93.7', basal: '', weekly: '690' };
  const first = calculatePeriods(doses, false, DEFAULT_SETTINGS)[0];
  assert.equal(first.bolusPens, 7n);
  assert.equal(first.weeklyPens, 1n);
  assert.equal(formatUnits(first.bolusUnits, first.scale), '2,100');
  assert.equal(formatUnits(first.weeklyUnits, first.scale), '700');
  const tiny = calculatePeriods({ ...EMPTY_DOSES, morning: '.001' }, false, DEFAULT_SETTINGS)[0];
  assert.equal(formatUnits(tiny.bolusUnits, tiny.scale), '14.007');
});

test('withholds results for invalid amounts and rejects zero-sized packages', () => {
  for (const value of ['-10', '15', '710', '7e2']) {
    assert.ok(getDoseError('weekly', value));
    assert.equal(calculatePeriods({ ...EMPTY_DOSES, weekly: value }, false, DEFAULT_SETTINGS), null);
  }
  assert.equal(getDoseError('weekly', '７００．０'), '');
  assert.ok(getDoseError('basal', '.'));
  assert.equal(getSettingError('monthlyChecks', '０'), '');
  assert.ok(getSettingError('sensorPack', '0'));
});

test('accepts only positive whole days that are safe to use as the starting period', () => {
  assert.equal(getSettingError('defaultDays', ' ０３０ '), '');
  for (const invalid of ['', '0', '7.5', '-1', '9007199254740992']) {
    assert.ok(getSettingError('defaultDays', invalid));
  }
});

test('strips only redundant leading zeroes from unit inputs', () => {
  const entries = [['0010', '10'], ['００10', '10'], ['000', '0'], ['000.50', '0.50'], ['.50', '.50'], ['', '']];
  for (const [input, expected] of entries) assert.equal(stripDoseLeadingZeros(input), expected);
});

test('joins the weekly input with a fixed trailing zero and rejects invalid prefixes', () => {
  for (const [prefix, units] of [['7', '70'], ['12', '120'], ['０７', '70'], ['70', '700'], ['0', ''], ['', '']]) {
    assert.equal(parseWeeklyDosePrefix(prefix), units);
  }
  for (const prefix of ['71', '700', '7.0', '7.5', '-7', '7e1']) {
    assert.equal(parseWeeklyDosePrefix(prefix), null);
  }
  const weekly = parseWeeklyDosePrefix('7');
  const [row] = calculatePeriods({ ...EMPTY_DOSES, weekly }, false, DEFAULT_SETTINGS, [28]);
  assert.equal(row.weeklyUnits, 320n);
  assert.equal(row.needles, 4n);
});

test('uses the exact day count and includes each weekly dose that falls within the period', () => {
  const doses = { ...EMPTY_DOSES, morning: '10', weekly: '70' };
  const settings = { ...DEFAULT_SETTINGS, monthlyChecks: '40' };
  const rows = calculatePeriods(doses, false, settings, [28, 29, 30, 60, 90, 92]);
  assert.deepEqual(rows.map(({ days, bolusUnits, weeklyUnits, needles, checks }) =>
    [days, bolusUnits, weeklyUnits, needles, checks],
  ), [
    [28, 336n, 320n, 32n, 38n],
    [29, 348n, 400n, 34n, 39n],
    [30, 360n, 400n, 35n, 40n],
    [60, 720n, 720n, 69n, 80n],
    [90, 1080n, 1040n, 103n, 120n],
    [92, 1104n, 1120n, 106n, 123n],
  ]);
});

test('counts only selected Ozempic doses and rounds up 2 mg pens across dispensing periods', () => {
  const periods = [28, 29, 56, 57];
  for (const [dose, expectedPens] of [['0', [0n, 0n, 0n, 0n]], ['0.25', [1n, 1n, 1n, 2n]],
    ['0.5', [1n, 2n, 2n, 3n]], ['1.0', [2n, 3n, 4n, 5n]]]) {
    const rows = calculatePeriods({ ...EMPTY_DOSES, ozempic: dose }, false, DEFAULT_SETTINGS, periods);
    assert.deepEqual(rows.map(({ ozempicPens }) => ozempicPens), expectedPens);
    const expectedShots = dose === '0' ? [0n, 0n, 0n, 0n] : [4n, 5n, 8n, 9n];
    assert.deepEqual(rows.map(({ ozempicShots }) => ozempicShots), expectedShots);
    assert.deepEqual(rows.map(({ needles }) => needles), expectedShots);
  }
});

test('reports the selected Ozempic amount in total mg across the period', () => {
  const rows = calculatePeriods({ ...EMPTY_DOSES, ozempic: '0.25' }, false, DEFAULT_SETTINGS, [28, 29]);
  assert.deepEqual(rows.map(({ ozempicTotalHundredths }) => formatUnits(ozempicTotalHundredths, 2)), ['1', '1.25']);
});

test('adds one needle per Ozempic injection before rounding needle boxes', () => {
  const doses = { ...EMPTY_DOSES, morning: '4', weekly: '70', ozempic: '0.5' };
  const settings = { ...DEFAULT_SETTINGS, needlePack: '32' };
  const [row] = calculatePeriods(doses, false, settings, [28]);
  assert.equal(row.needles, 36n);
  assert.equal(row.needleBoxes, 2n);
});

test('rounds dispensed needles to full 14-count bags while retaining the exact amounts', () => {
  const settings = { ...DEFAULT_SETTINGS, monthlyChecks: '0' };
  const rows = calculatePeriods({ ...EMPTY_DOSES, morning: '4' }, false, settings, [1, 14, 15, 135, 140]);
  assert.deepEqual(rows.map(({ needlesToDispense }) => needlesToDispense), [14n, 14n, 28n, 140n, 140n]);
  assert.deepEqual([rows[3].needles, rows[3].swabs], [135n, 135n]);
  assert.equal(calculatePeriods(EMPTY_DOSES, false, settings, [28])[0].needlesToDispense, 0n);
});

test('adds one swab per injection and puncture, including both weekly medications', () => {
  const doses = { ...EMPTY_DOSES, morning: '4', basal: '10', weekly: '70', ozempic: '0.5' };
  const [row] = calculatePeriods(doses, false, { ...DEFAULT_SETTINGS, monthlyChecks: '40' }, [29]);
  assert.deepEqual([row.needles, row.checks, row.swabs, row.swabBoxes], [68n, 39n, 107n, 2n]);
  const [smallerBox] = calculatePeriods(doses, false, { ...DEFAULT_SETTINGS, monthlyChecks: '40', swabPack: '50' }, [29]);
  assert.equal(smallerBox.swabBoxes, 3n);
});

test('keeps exact swab box boundaries and handles injection-only and measurement-only periods', () => {
  const doses = { ...EMPTY_DOSES, morning: '4', basal: '10' };
  const settings = { ...DEFAULT_SETTINGS, monthlyChecks: '40' };
  const rows = calculatePeriods(doses, false, settings, [30, 31]);
  assert.deepEqual(rows.map(({ swabs, swabBoxes }) => [swabs, swabBoxes]), [[100n, 1n], [104n, 2n]]);
  const noChecks = { ...settings, monthlyChecks: '0' };
  assert.equal(calculatePeriods(doses, false, noChecks, [30])[0].swabs, 60n);
  assert.equal(calculatePeriods(EMPTY_DOSES, false, settings, [30])[0].swabs, 40n);
  assert.equal(calculatePeriods(EMPTY_DOSES, false, noChecks, [30])[0].swabBoxes, 0n);
  assert.ok(getSettingError('swabPack', '0'));
});
