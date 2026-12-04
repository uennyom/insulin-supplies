import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SETTINGS,
  EMPTY_DOSES,
  calculateWeeks,
  formatUnits,
  getDoseError,
  getSettingError,
} from './calculation.mjs';

test('matches MAIN at weeks 1, 4 and 13 with the original settings and zero insulin', () => {
  const rows = calculateWeeks(EMPTY_DOSES, false, DEFAULT_SETTINGS);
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
  const regular = calculateWeeks(doses, false, settings)[3];
  const xr = calculateWeeks(doses, true, settings)[3];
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
  const first = calculateWeeks(doses, false, DEFAULT_SETTINGS)[0];
  assert.equal(first.bolusPens, 7n);
  assert.equal(first.weeklyPens, 1n);
  assert.equal(formatUnits(first.bolusUnits, first.scale), '2,100');
  assert.equal(formatUnits(first.weeklyUnits, first.scale), '700');
  const tiny = calculateWeeks({ ...EMPTY_DOSES, morning: '.001' }, false, DEFAULT_SETTINGS)[0];
  assert.equal(formatUnits(tiny.bolusUnits, tiny.scale), '14.007');
});

test('withholds results for invalid amounts and rejects zero-sized packages', () => {
  for (const value of ['-10', '15', '710', '7e2']) {
    assert.ok(getDoseError('weekly', value));
    assert.equal(calculateWeeks({ ...EMPTY_DOSES, weekly: value }, false, DEFAULT_SETTINGS), null);
  }
  assert.equal(getDoseError('weekly', '７００．０'), '');
  assert.ok(getDoseError('basal', '.'));
  assert.equal(getSettingError('monthlyChecks', '０'), '');
  assert.ok(getSettingError('sensorPack', '0'));
});
