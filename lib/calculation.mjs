export const DOSE_FIELDS = ['morning', 'noon', 'evening', 'basal', 'weekly'];

export const OZEMPIC_DOSES = [
  { label: '0', quarterMg: 0n },
  { label: '0.25', quarterMg: 1n },
  { label: '0.5', quarterMg: 2n },
  { label: '1.0', quarterMg: 4n },
];

export const EMPTY_DOSES = {
  ...Object.fromEntries(DOSE_FIELDS.map((field) => [field, ''])),
  ozempic: OZEMPIC_DOSES[0].label,
};

export const DEFAULT_SETTINGS = {
  defaultDays: '28',
  monthlyChecks: '60',
  cgm: '',
  sensorPack: '30',
  lancetPack: '30',
  needlePack: '70',
  swabPack: '100',
};

export const CGM_OPTIONS = [
  { id: 'libre', label: 'リブレ', days: 14 },
  { id: 'g7', label: 'G7', days: 10 },
];

export const WEEK_OPTIONS = Array.from({ length: 13 }, (_, index) => index + 1);
export const WEEK_DAYS = WEEK_OPTIONS.map((week) => week * 7);

export function normalizeNumber(value) {
  return value.trim().replace(/[０-９．]/g, (character) =>
    String.fromCharCode(character.charCodeAt(0) - 0xfee0),
  );
}

export function stripDoseLeadingZeros(value) {
  return value.replace(/^[0０]+(?=[0-9０-９])/, '');
}

function decimal(raw) {
  const value = normalizeNumber(raw);
  if (value === '') return { digits: 0n, scale: 0 };
  if (value.length > 24 || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  return { digits: BigInt(whole + fraction), scale: fraction.length };
}

export function getDoseError(field, value) {
  const number = decimal(value);
  if (field === 'weekly') {
    const factor = number && 10n ** BigInt(number.scale);
    if (!number || number.digits > 700n * factor || number.digits % (10n * factor) !== 0n) {
      return '元シートの入力範囲は 0〜700（10単位刻み）です。';
    }
  } else if (!number) {
    return '0以上の数字を入力してください。';
  }
  return '';
}

export function parseWeeklyDosePrefix(raw) {
  const prefix = stripDoseLeadingZeros(normalizeNumber(raw));
  if (prefix === '' || prefix === '0') return '';
  if (!/^\d+$/.test(prefix)) return null;

  const units = `${prefix}0`;
  return getDoseError('weekly', units) ? null : units;
}

export function getSettingError(field, value) {
  const whole = normalizeNumber(value);
  if (/^\d{1,24}$/.test(whole) && (field === 'monthlyChecks' || BigInt(whole) > 0n)) {
    return field === 'defaultDays' && !Number.isSafeInteger(Number(whole)) ? '入力できる日数を超えています。' : '';
  }
  return field === 'monthlyChecks' ? '0以上の整数を入力してください。' : '1以上の整数を入力してください。';
}

const ceilDivide = (amount, divisor) => (amount + divisor - 1n) / divisor;
export const NEEDLES_PER_BAG = 14n;

export function appliedStock(stock, packages) {
  return stock > packages ? packages : stock;
}

const countFormatter = new Intl.NumberFormat('ja-JP');
export const formatCount = (count) => countFormatter.format(count);

export function formatUnits(amount, scale) {
  if (!scale) return formatCount(amount);
  const factor = 10n ** BigInt(scale);
  const fraction = (amount % factor).toString().padStart(scale, '0').replace(/0+$/, '');
  return fraction ? `${formatCount(amount / factor)}.${fraction}` : formatCount(amount / factor);
}

// Main sheet A7:N19. Decimal inputs use exact integer arithmetic so a
// total at a package boundary does not round up due to floating-point error.
export function calculatePeriods(doses, xr, settings, dayCounts = WEEK_DAYS) {
  if (DOSE_FIELDS.some((field) => getDoseError(field, doses[field]))) return null;
  const ozempic = OZEMPIC_DOSES.find(({ label }) => label === (doses.ozempic ?? EMPTY_DOSES.ozempic));
  if (!ozempic) return null;

  const entries = DOSE_FIELDS.map((field) => decimal(doses[field]));
  const scale = Math.max(...entries.map((entry) => entry.scale));
  const factor = 10n ** BigInt(scale);
  const units = entries.map((entry) => entry.digits * 10n ** BigInt(scale - entry.scale));
  const [morning, noon, evening, basal, weekly] = units;
  const bolusShots = BigInt([morning, noon, evening].filter((dose) => dose > 0n).length);
  const dailyShots = bolusShots + (basal > 0n ? 1n : 0n);
  const bolusDaily = morning + noon + evening + 2n * factor * bolusShots;
  const basalDaily = basal > 0n ? basal + (xr ? 3n : 2n) * factor : 0n;
  const weeklyWithPrime = weekly > 0n ? weekly + 10n * factor : 0n;
  const cgm = CGM_OPTIONS.find(({ id }) => id === settings.cgm);
  const monthlyChecks = cgm ? 0n : BigInt(settings.monthlyChecks);
  const sensorPack = BigInt(settings.sensorPack);
  const lancetPack = BigInt(settings.lancetPack);
  const needlePack = BigInt(settings.needlePack);
  const swabPack = BigInt(settings.swabPack ?? DEFAULT_SETTINGS.swabPack);

  return dayCounts.map((dayCount) => {
    const days = BigInt(dayCount);
    // The supply estimate counts a scheduled weekly dose on day 1, then every 7 days.
    const scheduledWeeklyShots = ceilDivide(days, 7n);
    const weeklyShots = weekly > 0n ? scheduledWeeklyShots : 0n;
    const ozempicShots = ozempic.quarterMg > 0n ? scheduledWeeklyShots : 0n;
    const ozempicTotalQuarters = ozempic.quarterMg * ozempicShots;
    const bolusUnits = bolusDaily * days;
    const basalUnits = basalDaily * days;
    const weeklyUnits = weeklyWithPrime * weeklyShots;
    const injections = dailyShots * days + weeklyShots + ozempicShots;
    const checks = ceilDivide(days * monthlyChecks, 30n);
    const swabs = injections + checks;

    return {
      days: dayCount,
      scale,
      bolusUnits,
      basalUnits,
      weeklyUnits,
      bolusPens: ceilDivide(bolusUnits, 300n * factor),
      basalPens: ceilDivide(basalUnits, (xr ? 450n : 300n) * factor),
      weeklyPens: ceilDivide(weeklyUnits, 700n * factor),
      // One 2 mg Ozempic pen contains eight 0.25 mg increments.
      ozempicPens: ceilDivide(ozempicTotalQuarters, 8n),
      ozempicShots,
      ozempicTotalHundredths: ozempicTotalQuarters * 25n,
      needles: injections,
      needlesToDispense: ceilDivide(injections, NEEDLES_PER_BAG) * NEEDLES_PER_BAG,
      needleBoxes: ceilDivide(injections, needlePack),
      cgmSensors: cgm ? ceilDivide(days, BigInt(cgm.days)) : 0n,
      sensorBoxes: ceilDivide(checks, sensorPack),
      lancetBoxes: ceilDivide(checks, lancetPack),
      swabs,
      swabBoxes: ceilDivide(swabs, swabPack),
      checks,
    };
  });
}
