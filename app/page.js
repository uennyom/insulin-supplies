'use client';

import { useEffect, useRef, useState } from 'react';
import {
  CGM_OPTIONS,
  DEFAULT_SETTINGS,
  DOSE_FIELDS,
  EMPTY_DOSES,
  NEEDLES_PER_BAG,
  OZEMPIC_DOSES,
  WEEK_DAYS,
  WEEK_OPTIONS,
  appliedStock,
  calculatePeriods,
  formatCount,
  formatUnits,
  getDoseError,
  getSettingError,
  normalizeNumber,
  parseWeeklyDosePrefix,
  stripDoseLeadingZeros,
} from '../lib/calculation.mjs';

const MEALS = [
  ['morning', '朝'],
  ['noon', '昼'],
  ['evening', '夕'],
];

const SETTINGS_FIELDS = [
  ['defaultDays', '初期の交付日数', '日'],
  ['needlePack', '注射針', '本／箱'],
  ['sensorPack', '血糖測定用センサー', '枚／箱'],
  ['lancetPack', '穿刺針', '個／箱'],
  ['swabPack', '消毒綿', '枚／箱'],
];

const CHECK_PRESETS = ['0', '20', '30', '40', '60', '90', '120'];
const DAY_PRESETS_BY_WEEK = { 4: 30, 8: 60, 12: 90 };
const PERIOD_OPTIONS = WEEK_OPTIONS.flatMap((week) => {
  const weekOption = { days: week * 7, label: `${week} 週` };
  const days = DAY_PRESETS_BY_WEEK[week];
  return days ? [weekOption, { days, label: `${days} 日` }] : [weekOption];
});
const WEEKLY_RESULT_COLUMNS = [
  ['bolusPens', 'ボーラス', '本'],
  ['basalPens', '基礎', '本'],
  ['weeklyPens', 'アウィクリ', '本'],
  ['ozempicPens', 'オゼンピック', '本'],
  ['needleBoxes', '注射針', '箱'],
  ['sensorBoxes', 'センサー', '箱'],
  ['lancetBoxes', '穿刺針', '箱'],
  ['swabBoxes', '消毒綿', '箱'],
];

function settingsKey() {
  const path = window.location.pathname.replace(/\/(?:index\.html)?$/, '');
  return `insulin-supplies:settings:v1:${path}`;
}

function DoseField({ field, label, unit, value, onChange, onNext, inputRefs, hideLabel = false }) {
  const weekly = field === 'weekly';
  const error = weekly
    ? (parseWeeklyDosePrefix(value) === null ? '十の位以上を0〜70の整数で入力してください。' : '')
    : getDoseError(field, value);
  const errorId = `${field}-error`;

  function changeValue(raw) {
    const stripped = stripDoseLeadingZeros(raw);
    onChange(field, weekly && /^[0０]$/.test(stripped) ? '' : stripped);
  }

  return (
    <div className="dose-field">
      <label htmlFor={field} className={hideLabel ? 'sr-only' : 'field-label'}>{label}</label>
      <div className="number-field dose-number-field">
        <input
          id={field}
          ref={(element) => { inputRefs.current[field] = element; }}
          type="text"
          inputMode={weekly ? 'numeric' : 'decimal'}
          enterKeyHint={weekly ? 'done' : 'next'}
          autoComplete="off"
          spellCheck={false}
          maxLength={24}
          placeholder={weekly ? undefined : '0'}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => {
            const { value } = event.target;
            if (event.nativeEvent.isComposing) onChange(field, value);
            else changeValue(value);
          }}
          onBlur={(event) => changeValue(normalizeNumber(event.target.value))}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              if (!error) onNext(field, event.currentTarget);
            }
          }}
        />
        {weekly && <strong className="weekly-fixed-zero" aria-hidden="true">0</strong>}
        <span aria-hidden="true">{unit}</span>
      </div>
      {error && <p id={errorId} className="field-error">{error}</p>}
    </div>
  );
}

function SettingsDialog({ dialogRef, settings, onSave }) {
  const [draft, setDraft] = useState(settings);
  const [attempted, setAttempted] = useState(false);

  function change(field, value) {
    setDraft((existing) => ({ ...existing, [field]: value }));
  }

  function save(event) {
    event.preventDefault();
    setAttempted(true);
    const firstInvalid = SETTINGS_FIELDS.find(([field]) => getSettingError(field, draft[field]))?.[0];
    if (firstInvalid) {
      event.currentTarget.elements.namedItem(firstInvalid)?.focus();
      return;
    }

    const next = Object.fromEntries(SETTINGS_FIELDS.map(([field]) =>
      [field, BigInt(normalizeNumber(draft[field])).toString()],
    ));
    onSave(next);
    dialogRef.current.close();
  }

  function settingInput(field, label, unit) {
    const error = attempted && getSettingError(field, draft[field]);
    const id = `setting-${field}`;
    return (
      <div className="setting-field" key={field}>
        <label className="field-label" htmlFor={id}>{label}</label>
        <div className="number-field">
          <input
            id={id}
            name={field}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={24}
            value={draft[field]}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(event) => change(field, event.target.value)}
          />
          <span aria-hidden="true">{unit}</span>
        </div>
        {error && <p id={`${id}-error`} className="field-error">{error}</p>}
      </div>
    );
  }

  return (
    <dialog className="settings-dialog" ref={dialogRef} aria-labelledby="settings-title">
      <form onSubmit={save}>
        <div className="dialog-heading">
          <h2 id="settings-title">設定</h2>
          <button type="button" className="dialog-close" aria-label="設定を閉じる" onClick={() => dialogRef.current.close()}>
            ×
          </button>
        </div>
        <div className="dialog-body">
          <div className="settings-fields">
            {SETTINGS_FIELDS.map(([field, label, unit]) => settingInput(field, label, unit))}
          </div>
        </div>
        <div className="dialog-actions">
          <button type="button" className="secondary-button" onClick={() => {
            setDraft(DEFAULT_SETTINGS);
            setAttempted(false);
          }}>初期値に戻す</button>
          <button type="submit" className="primary-button">設定を保存</button>
        </div>
      </form>
    </dialog>
  );
}

function MeasurementMenu({ value, cgm, onChange }) {
  const [draft, setDraft] = useState(null);
  const error = draft !== null && getSettingError('monthlyChecks', draft);

  function choose(changes) {
    setDraft(null);
    onChange(changes);
  }

  function chooseCount(count) {
    choose({ monthlyChecks: count, cgm: '' });
  }

  return (
    <section className="card period-card" aria-labelledby="measurement-title">
      <div className="measurement-heading">
        <h2 id="measurement-title">測定回数</h2>
        <div className="number-field">
          <input type="text" inputMode="numeric" autoComplete="off" maxLength={24}
            aria-label="血糖測定回数（回／月）" aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'measurement-error' : undefined}
            value={draft ?? (cgm ? '' : value)}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={(event) => {
              if (event.relatedTarget?.closest?.('.check-presets')) return;
              if (draft !== null && !error) chooseCount(BigInt(normalizeNumber(draft)).toString());
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && !error) event.currentTarget.blur();
            }} />
          <span aria-hidden="true">回／月</span>
        </div>
      </div>
      {error && <p id="measurement-error" className="field-error">{error}</p>}
      <div className="check-presets" role="group" aria-label="測定回数・CGMの選択">
        {CHECK_PRESETS.map((count) => (
          <button key={count} type="button" aria-pressed={!cgm && value === count}
            onClick={() => chooseCount(count)}>{count}</button>
        ))}
        {CGM_OPTIONS.map(({ id, label }) => (
          <button key={id} type="button" className="cgm-choice" aria-pressed={cgm?.id === id}
            onClick={() => choose({ cgm: id })}>{label}</button>
        ))}
      </div>
    </section>
  );
}

function ResultTile({ id, label, value, unit, detail, stock, onAdjust, packageSize = 1n, stockUnit = unit, supply = false }) {
  const packages = value / packageSize;
  const remaining = stock[id] ?? 0n;
  const dispense = (packages - appliedStock(remaining, packages)) * packageSize;

  return (
    <div className={supply ? 'result-tile supply-tile' : 'result-tile'}>
      <dt>{label}</dt>
      <dd aria-live="polite"><strong>{formatCount(dispense)}</strong><span>{unit}</span></dd>
      <dd className="result-detail">{detail}</dd>
      <dd className="stock-adjustment">
        <span className="stock-count">残数 {formatCount(remaining)}{stockUnit}</span>
        <div className="stock-buttons" role="group" aria-label={`${label}の残数調整`}>
          <button type="button" aria-label={`${label}の交付数を${stockUnit}単位で減らす`}
            disabled={dispense === 0n} onClick={() => onAdjust(id, packages, 1n)}>−</button>
          <button type="button" aria-label={`${label}の交付数を${stockUnit}単位で増やす`}
            disabled={remaining === 0n} onClick={() => onAdjust(id, packages, -1n)}>＋</button>
        </div>
      </dd>
    </div>
  );
}

function InjectionResults({ row, xr, stock, onAdjust }) {
  const products = [
    ['bolus', 'ボーラス', row.bolusPens, `${formatUnits(row.bolusUnits, row.scale)} 単位`],
    [xr ? 'basal-xr' : 'basal', xr ? '基礎（XR）' : '基礎（通常）', row.basalPens, `${formatUnits(row.basalUnits, row.scale)} 単位`],
    ['weekly', 'アウィクリ700', row.weeklyPens, `${formatUnits(row.weeklyUnits, row.scale)} 単位`],
    ['ozempic', 'オゼンピック', row.ozempicPens, `${formatUnits(row.ozempicTotalHundredths, 2)} mg`],
  ].filter(([, , pens]) => pens > 0n);

  return (
    <>
      <h3>注射製剤・注射針</h3>
      <dl className="tile-grid">
        {products.map(([id, label, pens, detail]) => (
          <ResultTile key={id} id={id} label={label} value={pens} unit="本" detail={detail}
            stock={stock} onAdjust={onAdjust} />
        ))}
        <ResultTile id="needles" label="注射針" value={row.needlesToDispense} unit="本" supply
          packageSize={NEEDLES_PER_BAG} stockUnit="袋" stock={stock} onAdjust={onAdjust}
          detail={`${formatCount(row.needles)} 本必要`} />
      </dl>
    </>
  );
}

function WeeklyResultsTable({ rows, days, cgm }) {
  const columns = [
    ...WEEKLY_RESULT_COLUMNS,
    ...(cgm ? [['cgmSensors', cgm.label, '個']] : []),
  ].filter(([field]) => rows.some((row) => row[field] > 0n));

  return (
    <div className="comparison">
      <h3 id="weekly-results-title">1〜13週の交付数（残数調整前）</h3>
      {columns.length ? (
        <div className="table-scroll" role="region" aria-labelledby="weekly-results-title" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">期間</th>
                {columns.map(([field, label, unit]) => (
                  <th key={field} scope="col">{label}<br />（{unit}）</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={item.days} className={item.days === days ? 'selected-week' : undefined}>
                  <th scope="row">{item.days / 7}週</th>
                  {columns.map(([field]) => <td key={field}>{formatCount(item[field])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="comparison-empty">表示する交付数がありません。</p>}
    </div>
  );
}

function Results({ row, rows, days, settings, xr, cgm, stock, onAdjust }) {
  const weeks = WEEK_DAYS.includes(days) ? days / 7 : null;
  return (
    <section className="card results-card" aria-labelledby="results">
      <div className="results-heading">
        <h2 id="results">交付数の目安</h2>
        <span>{weeks ? `${weeks} 週間分` : `${days} 日分`}</span>
      </div>
      {row ? (
        <div className="results-body">
          <InjectionResults row={row} xr={xr} stock={stock} onAdjust={onAdjust} />

          <div className="supplies-heading">
            <h3>注射・測定物品</h3>
            {cgm ? <p>CGM <strong>{cgm.label}</strong></p>
              : <p>血糖測定 <strong>{formatCount(row.checks)}</strong> 回</p>}
          </div>
          <dl className="tile-grid supplies-grid">
            {row.checks > 0n && (
              <>
                <ResultTile id="sensor" label="センサー" value={row.sensorBoxes} unit="箱" stock={stock} onAdjust={onAdjust}
                  detail={`${formatCount(BigInt(settings.sensorPack))} 枚／箱`} />
                <ResultTile id="lancet" label="穿刺針" value={row.lancetBoxes} unit="箱" stock={stock} onAdjust={onAdjust}
                  detail={`${formatCount(BigInt(settings.lancetPack))} 個／箱`} />
              </>
            )}
            {cgm && (
              <ResultTile id={cgm.id} label={`${cgm.label}センサー`} value={row.cgmSensors} unit="個"
                stock={stock} onAdjust={onAdjust} detail={`${cgm.days}日／個 · ${formatCount(row.cgmSensors)}個必要`} />
            )}
            <ResultTile id="swabs" label="消毒綿" value={row.swabBoxes} unit="箱" stock={stock} onAdjust={onAdjust}
              detail={`${formatCount(row.swabs)} 枚必要`} />
          </dl>
          <WeeklyResultsTable rows={rows} days={days} cgm={cgm} />
        </div>
      ) : <p className="result-error" role="status">赤く表示された入力欄を確認してください。</p>}
    </section>
  );
}

export default function HomePage() {
  const [doses, setDoses] = useState(EMPTY_DOSES);
  const [stock, setStock] = useState({});
  const [xr, setXr] = useState(false);
  const [days, setDays] = useState(Number(DEFAULT_SETTINGS.defaultDays));
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [dialogVersion, setDialogVersion] = useState(0);
  const [status, setStatus] = useState('');
  const inputRefs = useRef({});
  const settingsButton = useRef(null);
  const settingsDialog = useRef(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(settingsKey()));
      if (!saved) return;
      const next = Object.fromEntries(Object.entries(DEFAULT_SETTINGS).map(([field, fallback]) => {
        const value = saved[field];
        if (field === 'cgm') return [field, CGM_OPTIONS.find(({ id }) => id === value)?.id ?? fallback];
        const valid = typeof value === 'string' && !getSettingError(field, value);
        return [field, valid ? BigInt(normalizeNumber(value)).toString() : fallback];
      }));
      setSettings(next);
      setDays(Number(next.defaultDays));
    } catch {
      // A fresh page can still calculate when storage is unavailable.
    }
  }, []);

  useEffect(() => {
    if (!dialogVersion) return;
    const dialog = settingsDialog.current;
    dialog.showModal();
    const restoreFocus = () => settingsButton.current?.focus();
    dialog.addEventListener('close', restoreFocus, { once: true });
    return () => dialog.removeEventListener('close', restoreFocus);
  }, [dialogVersion]);

  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(''), 4200);
    return () => window.clearTimeout(timer);
  }, [status]);

  function updateDose(field, value) {
    setDoses((current) => current[field] === value ? current : { ...current, [field]: value });
    setStatus('');
  }

  function nextDose(field, input) {
    const next = DOSE_FIELDS[DOSE_FIELDS.indexOf(field) + 1];
    if (next) inputRefs.current[next]?.focus();
    else input.blur();
  }

  function clearDoses() {
    setDoses(EMPTY_DOSES);
    setStock({});
    setXr(false);
    setStatus('処方単位と残数をクリアしました。');
    window.scrollTo(0, 0);
  }

  function adjustStock(id, packages, step) {
    setStock((current) => {
      const next = (current[id] ?? 0n) + step;
      if (next < 0n || (step > 0n && next > packages)) return current;
      return { ...current, [id]: next };
    });
  }

  function saveSettings(changes, message = '') {
    const next = { ...settings, ...changes };
    setSettings(next);
    if (next.defaultDays !== settings.defaultDays) setDays(Number(next.defaultDays));
    try {
      localStorage.setItem(settingsKey(), JSON.stringify(next));
      setStatus(message);
    } catch {
      setStatus('変更を反映しました。このブラウザには保存できませんでした。');
    }
  }

  const cgm = CGM_OPTIONS.find(({ id }) => id === settings.cgm);
  const weeklyUnits = parseWeeklyDosePrefix(doses.weekly);
  const [row, ...rows] = (weeklyUnits === null
    ? null
    : calculatePeriods({ ...doses, weekly: weeklyUnits }, xr, settings, [days, ...WEEK_DAYS])) ?? [];
  const doseField = (field, label, unit, hideLabel) => (
    <DoseField key={field} field={field} label={label} unit={unit} hideLabel={hideLabel}
      value={doses[field]} onChange={updateDose} onNext={nextDose} inputRefs={inputRefs} />
  );

  return (
    <div className="page">
      <header className="app-bar">
        <div className="bar-inner">
          <button type="button" className="bar-button clear-button" onClick={clearDoses}>
            <span aria-hidden="true">↶</span>クリア
          </button>
          <div className="brand">
            <span className="brand-mark" aria-hidden="true" />
            <span>交付数計算</span>
          </div>
          <button type="button" className="bar-button settings-button" ref={settingsButton}
            aria-haspopup="dialog" onClick={() => setDialogVersion((version) => version + 1)}>
            <span aria-hidden="true">⚙</span>設定
          </button>
        </div>
      </header>

      <main className="workspace">
        <h1 className="intro">インスリン・注射物品計算</h1>
        <div className="app-grid">
          <section className="card dose-card" aria-labelledby="dose-title">
            <h2 id="dose-title" className="card-heading">処方単位</h2>
            <div className="dose-section" role="group" aria-labelledby="bolus-label">
              <div className="dose-caption">
                <h3 id="bolus-label">ボーラス</h3>
              </div>
              <div className="meal-grid">
                {MEALS.map(([field, label]) => doseField(field, label, '単位', false))}
              </div>
            </div>
            <div className="dose-section" role="group" aria-labelledby="basal-label">
              <div className="dose-caption with-switch">
                <h3 id="basal-label">基礎インスリン</h3>
                <div className="segmented" role="group" aria-label="基礎インスリンの製剤">
                  <label>
                    <input type="radio" name="basal-type" checked={!xr} onChange={() => { setXr(false); setStatus(''); }} />
                    <span>通常</span>
                  </label>
                  <label>
                    <input type="radio" name="basal-type" checked={xr} onChange={() => { setXr(true); setStatus(''); }} />
                    <span>XR</span>
                  </label>
                </div>
              </div>
              {doseField('basal', '基礎インスリンの単位', '単位', true)}
            </div>
            <div className="dose-section" role="group" aria-labelledby="weekly-label">
              <div className="dose-caption">
                <h3 id="weekly-label">アウィクリ700</h3>
                <span>十の位以上を入力</span>
              </div>
              {doseField('weekly', 'アウィクリ700の十の位以上（一の位は0単位で固定）', '単位／週', true)}
            </div>
            <div className="dose-section" role="group" aria-labelledby="glp1-label">
              <div className="dose-caption">
                <h3 id="glp1-label">GLP-1</h3>
                <span>週1回</span>
              </div>
              <p id="ozempic-label" className="field-label">オゼンピック皮下注2mg</p>
              <div className="ozempic-choices" role="group" aria-labelledby="ozempic-label">
                {OZEMPIC_DOSES.map(({ label }) => (
                  <button key={label} type="button" aria-pressed={doses.ozempic === label}
                    onClick={() => updateDose('ozempic', label)}>{label === EMPTY_DOSES.ozempic ? 'なし' : `${label} mg`}</button>
                ))}
              </div>
            </div>
          </section>

          <div className="summary-column">
            <section className="card period-card" aria-labelledby="period-title">
              <h2 id="period-title" className="period-heading">交付期間</h2>
              <div className="period-choices" role="group" aria-labelledby="period-title">
                {PERIOD_OPTIONS.map((option) => (
                  <button key={option.days} type="button" aria-pressed={days === option.days}
                    onClick={() => setDays(option.days)}>{option.label}</button>
                ))}
              </div>
              <div className="period-adjust" role="group" aria-label="交付日数の調整">
                <button type="button" aria-label="交付日数を1日減らす" disabled={days <= 1}
                  onClick={() => setDays((current) => Math.max(1, current - 1))}>−</button>
                <output className="adjusted-days" aria-live="polite">{days} 日</output>
                <button type="button" aria-label="交付日数を1日増やす" disabled={days >= Number.MAX_SAFE_INTEGER}
                  onClick={() => setDays((current) => Math.min(Number.MAX_SAFE_INTEGER, current + 1))}>＋</button>
              </div>
            </section>
            <MeasurementMenu value={settings.monthlyChecks} cgm={cgm} onChange={saveSettings} />
            <Results row={row} rows={rows} days={days} settings={settings} xr={xr} cgm={cgm}
              stock={stock} onAdjust={adjustStock} />
          </div>
        </div>
      </main>

      <div className={status ? 'status-toast' : 'sr-only'} role="status">{status}</div>
      <SettingsDialog key={dialogVersion} dialogRef={settingsDialog} settings={settings}
        onSave={(changes) => saveSettings(changes, '設定を保存しました。')} />
    </div>
  );
}
