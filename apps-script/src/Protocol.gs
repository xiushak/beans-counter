const BEANS_INBOX_HEADERS = [
  'Operation ID', 'Envelope', 'Signature', 'Status', 'Updated At', 'Message', 'Result', 'Attempts',
];
const BEANS_HISTORY_HEADERS = [
  'Operation ID', 'Operation SHA-256', 'Type', 'Applied At', 'Actor', 'State', 'Result',
  'Target', 'Before', 'After',
];
const BEANS_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const BEANS_MONTH = /^(?:19|20|21)\d{2}-(?:0[1-9]|1[0-2])$/;
const BEANS_MAX_BODY = 20_000;
const BEANS_MAX_TTL_MS = 60 * 60 * 1000;
const BEANS_MAX_CLOCK_SKEW_MS = 60_000;
const BEANS_FIELD_LIMITS = { category: 250, subcategory: 250, tags: 250, memo: 1_000 };

class BeansCommandFailure extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function beansFailure(status, message) {
  throw new BeansCommandFailure(status, message);
}

function beansRequirePayload(ok) {
  if (!ok) beansFailure('failed', 'Command payload is invalid.');
}

function beansHasKeys(value, required, optional = []) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return required.every((key) => beansOwn(value, key)) &&
    keys.every((key) => required.includes(key) || optional.includes(key));
}

function beansOwn(value, key) {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function beansIsText(value, length) {
  return typeof value === 'string' && value.length <= length && !value.includes('\u0000');
}

function beansIsTimestamp(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
    !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value;
}

function beansIsDate(value) {
  return typeof value === 'string' && /^(19|20|21)\d{2}-\d{2}-\d{2}$/.test(value) &&
    beansIsTimestamp(`${value}T00:00:00.000Z`);
}

function beansHex(bytes) {
  return bytes.map((byte) => (byte & 255).toString(16).padStart(2, '0')).join('');
}

function beansMatchesHash(actual, expected) {
  if (!/^[0-9a-f]{64}$/.test(actual)) return false;
  let difference = 0;
  for (let index = 0; index < actual.length; index++) {
    difference |= actual.charCodeAt(index) ^ expected.charCodeAt(index);
  }
  return difference === 0;
}

function beansReadCommand(id, raw, signature, secret) {
  if (typeof id !== 'string' || !BEANS_UUID.test(id) || typeof signature !== 'string' ||
    !beansIsText(raw, BEANS_MAX_BODY) || !raw.length) {
    beansFailure('failed', 'Command signature or envelope is invalid.');
  }
  const check = beansHex(Utilities.computeHmacSha256Signature(raw, secret, Utilities.Charset.UTF_8));
  if (!beansMatchesHash(signature, check)) {
    beansFailure('failed', 'Command signature or envelope is invalid.');
  }

  let envelope;
  try {
    envelope = JSON.parse(raw);
  } catch {
    beansFailure('failed', 'Command signature or envelope is invalid.');
  }
  if (!beansHasKeys(envelope, ['version', 'id', 'actor', 'type', 'issuedAt', 'expiresAt', 'payload']) ||
    envelope.version !== 1 || envelope.id !== id || typeof envelope.actor !== 'string' ||
    !/^[A-Za-z0-9._:@-]{1,255}$/.test(envelope.actor) || typeof envelope.type !== 'string' ||
    !beansIsTimestamp(envelope.issuedAt) || !beansIsTimestamp(envelope.expiresAt)) {
    beansFailure('failed', 'Command signature or envelope is invalid.');
  }
  const issued = Date.parse(envelope.issuedAt);
  const expires = Date.parse(envelope.expiresAt);
  if (expires <= issued || expires - issued > BEANS_MAX_TTL_MS || issued > Date.now() + BEANS_MAX_CLOCK_SKEW_MS) {
    beansFailure('failed', 'Command timing is invalid.');
  }

  beansValidatePayload(envelope.type, envelope.payload);
  const operation = JSON.stringify([envelope.actor, envelope.type, envelope.payload]);
  const digest = beansHex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, operation, Utilities.Charset.UTF_8));
  return { envelope, digest, expires };
}

function beansValidatePayload(type, payload) {
  switch (type) {
    case 'transaction.correct':
      beansRequirePayload(beansHasKeys(payload, ['sheet', 'recordId', 'changes', 'expected']) &&
        typeof payload.sheet === 'string' && BEANS_MONTH.test(payload.sheet) &&
        typeof payload.recordId === 'string' && BEANS_UUID.test(payload.recordId));
      beansRequirePayload(beansHasKeys(payload.changes, [], Object.keys(BEANS_FIELD_LIMITS)) &&
        Object.keys(payload.changes).length > 0 && beansHasKeys(payload.expected, Object.keys(payload.changes)));
      for (const field of Object.keys(payload.changes)) {
        beansRequirePayload(beansIsText(payload.changes[field], BEANS_FIELD_LIMITS[field]) &&
          beansIsText(payload.expected[field], BEANS_FIELD_LIMITS[field]));
      }
      break;
    case 'dashboard.save':
      beansValidateDashboard(payload);
      break;
    case 'review.decide':
      beansValidateReview(payload);
      break;
    case 'sync.script':
    case 'sync.ai':
    case 'sync.both':
    case 'review.run':
      beansRequirePayload(beansHasKeys(payload, []));
      break;
    default:
      beansFailure('failed', 'Command type is unsupported.');
  }
}

function beansValidateDashboard(payload) {
  beansRequirePayload(beansHasKeys(payload, ['expectedRevision', 'charts']) &&
    typeof payload.expectedRevision === 'string' &&
    (payload.expectedRevision === '' || BEANS_UUID.test(payload.expectedRevision)) &&
    Array.isArray(payload.charts) && payload.charts.length <= 8);
  const seen = new Set();
  for (const chart of payload.charts) {
    beansRequirePayload(beansHasKeys(chart, ['id', 'title', 'metric', 'period', 'start', 'end'], ['kind', 'category', 'card']) &&
      typeof chart.id === 'string' && BEANS_UUID.test(chart.id) && !seen.has(chart.id) &&
      beansIsText(chart.title, 80) && chart.title.trim().length > 0 && ['gross', 'net'].includes(chart.metric) &&
      ['day', 'week', 'month', 'year'].includes(chart.period) && beansIsDate(chart.start) && beansIsDate(chart.end) &&
      chart.start <= chart.end && (!beansOwn(chart, 'kind') || ['bar', 'line'].includes(chart.kind)) &&
      (!beansOwn(chart, 'category') || (chart.metric === 'net' && beansIsText(chart.category, 80))) &&
      (!beansOwn(chart, 'card') || (beansIsText(chart.card, 300) && chart.card.trim().length > 0)));
    seen.add(chart.id);
  }
}

function beansValidateReview(payload) {
  beansRequirePayload(beansHasKeys(payload, ['transactionId', 'expected', 'decision', 'note']) &&
    typeof payload.transactionId === 'string' && /^[A-Za-z0-9_-]{8,128}$/.test(payload.transactionId) &&
    !BEANS_MONTH.test(payload.transactionId) && ['approve', 'edit', 'dismiss', 'defer'].includes(payload.decision) &&
    beansIsText(payload.note, 500) && (payload.decision !== 'edit' || payload.note.trim().length > 0));
  const expected = payload.expected;
  beansRequirePayload(beansHasKeys(expected, ['dateSerial', 'merchant', 'amountMinor', 'alertStatus', 'reason']) &&
    Number.isInteger(expected.dateSerial) && expected.dateSerial > 0 && expected.dateSerial <= 2_958_465 &&
    Number.isSafeInteger(expected.amountMinor) && beansIsText(expected.merchant, 300) && expected.merchant.trim().length > 0 &&
    beansIsText(expected.alertStatus, 160) && beansIsText(expected.reason, 160) && expected.reason.trim().length > 0);
}
