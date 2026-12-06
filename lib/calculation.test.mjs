import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SETTINGS,
  EMPTY_DOSES,
  calculatePeriods,
  formatUnits,
  getDoseError,
  getSettingError,
  parseWeeklyDosePrefix,
  stripDoseLeadingZeros,
} from './calculation.mjs';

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
