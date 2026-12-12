const assert = require('assert');
const C = require('./dogruluk-core.js');
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, '\n    ', e.message); } };

console.log('alignByTime');
t('pairs only matching timestamps with finite values', () => {
  const p = C.alignByTime([1, 2, 3], [10, NaN, 30], [1, 3, 4], [9, 29, 99]);
  assert.deepStrictEqual(p.map(x => [x.t, x.f, x.o]), [[1, 10, 9], [3, 30, 29]]);
});
t('missing series returns empty', () => assert.strictEqual(C.alignByTime(null, null, [1], [1]).length, 0));

console.log('continuous metrics');
t('perfect forecast -> zero error', () => {
  const m = C.continuousMetrics([{ f: 5, o: 5 }, { f: 1, o: 1 }]);
  assert.deepStrictEqual([m.bias, m.mae, m.rmse], [0, 0, 0]);
});
t('constant +2 bias', () => {
  const m = C.continuousMetrics([{ f: 3, o: 1 }, { f: 4, o: 2 }]);
  assert.deepStrictEqual([m.bias, m.mae, m.rmse], [2, 2, 2]);
});
t('mixed errors: MAE and bias differ (cancellation)', () => {
  const m = C.continuousMetrics([{ f: 1, o: 0 }, { f: -1, o: 0 }]);
  assert.strictEqual(m.bias, 0); assert.strictEqual(m.mae, 1);
});
t('empty -> nulls, not zeros', () => assert.strictEqual(C.continuousMetrics([]).mae, null));

console.log('precipitation contingency');
t('hit / miss / false alarm / correct negative counted', () => {
  const pairs = [
    { f: 1, o: 1 },   // hit
    { f: 0, o: 1 },   // miss
    { f: 1, o: 0 },   // false alarm
    { f: 0, o: 0 },   // correct negative
  ];
  const c = C.precipContingency(pairs, 0.1);
  assert.deepStrictEqual([c.hits, c.misses, c.falseAlarms, c.correctNegatives], [1, 1, 1, 1]);
  assert.strictEqual(c.pod, 0.5); assert.strictEqual(c.far, 0.5); assert.strictEqual(c.csi, 0.33);
});
t('threshold: 0.05 mm is not rain at 0.1 mm threshold', () => {
  const c = C.precipContingency([{ f: 0.05, o: 0.05 }], 0.1);
  assert.strictEqual(c.correctNegatives, 1);
});
t('no observed rain events -> POD is null, not zero', () => {
  assert.strictEqual(C.precipContingency([{ f: 0, o: 0 }]).pod, null);
});

console.log('horizon and key lookup');
t('previous_day suffix maps to horizon days', () => {
  assert.strictEqual(C.horizonOfKey('temperature_2m_previous_day2'), 2);
  assert.strictEqual(C.horizonOfKey('temperature_2m'), null);
});
t('findKey accepts plain name and model-suffixed name', () => {
  assert.strictEqual(C.findKey({ temperature_2m_previous_day1: [] }, 'temperature_2m_previous_day1'), 'temperature_2m_previous_day1');
  assert.strictEqual(C.findKey({ temperature_2m_previous_day1_ecmwf: [] }, 'temperature_2m_previous_day1'), 'temperature_2m_previous_day1_ecmwf');
  assert.strictEqual(C.findKey({ x: [] }, 'temperature_2m_previous_day1'), null);
});

console.log('horizon stats (model + app rule)');
t('horizonStats: temperature bias, rain POD and rule contingency from one call', () => {
  const time = [0, 3600, 7200, 10800];
  const obs = { time, temperature_2m: [1, 1, 1, 1], precipitation: [0.5, 0, 0.5, 0], wind_speed_10m: [2, 2, 2, 2] };
  const h = {
    time,
    temperature_2m_previous_day1: [2, 2, 2, 2],
    precipitation_previous_day1: [0.5, 0, 0, 0],
    wind_speed_10m_previous_day1: [3, 3, 3, 3],
    precipitation_probability_previous_day1: [80, 10, 60, 10],
  };
  const s = C.horizonStats(h, obs, 1);
  assert.strictEqual(s.sicaklik.bias, 1);
  assert.strictEqual(s.yagis.hits, 1);      // t=0: 0.5 tahmin, 0.5 gerçek
  assert.strictEqual(s.yagis.misses, 1);    // t=7200: tahmin 0, gerçek 0.5
  assert.strictEqual(s.kural.hits, 2);      // t=0 (olasılık 80) ve t=7200 (olasılık 60): ikisinde de yağış oldu
  assert.strictEqual(s.kural.falseAlarms, 0);
  assert.strictEqual(s.kural.correctNegatives, 2); // t=3600 ve t=10800: olasılık 10, yağış yok
});
t('horizonStats: rule is null when probability field missing (not assumed)', () => {
  const time = [0];
  const obs = { time, temperature_2m: [1], precipitation: [0], wind_speed_10m: [1] };
  const h = { time, temperature_2m_previous_day1: [1], precipitation_previous_day1: [0], wind_speed_10m_previous_day1: [1] };
  assert.strictEqual(C.horizonStats(h, obs, 1).kural, null);
});
t('horizonStats: missing core fields throws a clear error', () => {
  assert.throws(() => C.horizonStats({ time: [0] }, { time: [0], temperature_2m: [1], precipitation: [0], wind_speed_10m: [1] }, 1), /alanları bulunamadı/);
});

console.log('probability diagnostics');
t('all-zero probabilities -> hepsi_sifir, rule NOT evaluated', () => {
  const time = [0, 3600];
  const obs = { time, temperature_2m: [1, 1], precipitation: [0.5, 0], wind_speed_10m: [1, 1] };
  const h = { time, temperature_2m_previous_day1: [1, 1], precipitation_previous_day1: [0, 0], wind_speed_10m_previous_day1: [1, 1], precipitation_probability_previous_day1: [0, 0] };
  const s = C.horizonStats(h, obs, 1);
  assert.strictEqual(s.olasilik.durum, 'hepsi_sifir');
  assert.strictEqual(s.kural, null);
});
t('0-1 scale -> belirsiz_olcek, rule NOT evaluated (avoids silent 0 threshold miss)', () => {
  const d = C.olasilikTanisi({ precipitation_probability_previous_day1: [0.2, 0.9] }, 1);
  assert.strictEqual(d.durum, 'belirsiz_olcek'); assert.strictEqual(d.kuralGecerli, false);
});
t('0-100 scale -> ok, counts hours at/above threshold', () => {
  const d = C.olasilikTanisi({ precipitation_probability_previous_day1: [10, 40, 75] }, 1);
  assert.strictEqual(d.durum, 'ok'); assert.strictEqual(d.esikUstuSaat, 2); assert.strictEqual(d.kuralGecerli, true);
});
t('missing field -> alan_yok', () => assert.strictEqual(C.olasilikTanisi({}, 1).durum, 'alan_yok'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
