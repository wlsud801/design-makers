import { colorGaugeField } from './color-edit.js';

export const GAUGE_MIN = 0.1;
export const GAUGE_MAX = 200;

export function validGaugeCount(count) {
  return Number.isFinite(count) && count >= GAUGE_MIN && count <= GAUGE_MAX;
}

export function colorGauge(doc) {
  const gauge = doc.type === 'color' ? doc[colorGaugeField(doc)] : null;
  return gauge && validGaugeCount(gauge.stitches) && validGaugeCount(gauge.rows) ? gauge : null;
}

export function cellAspectRatio(doc) {
  const gauge = colorGauge(doc);
  return gauge ? gauge.rows / gauge.stitches : 1;
}

export function finishedSizeCm(doc) {
  const gauge = colorGauge(doc);
  return gauge ? { width: doc.width * 10 / gauge.stitches, height: doc.height * 10 / gauge.rows } : null;
}
