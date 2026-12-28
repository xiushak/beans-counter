export const sapphire = "Chase Sapphire Preferred";
export type LedgerEntry = {
  ending: string;
  date: string;
  cents: number;
  merchant: string;
  refs: string[];
  authorization: boolean;
};
const header = "Transaction Date,Post Date,Description,Category,Type,Amount,Memo";

function csv(text: string) {
  if (text.length > 1_000_000) throw Error("File too large.");
  const rows: string[][] = [];
  let fields: string[] = [],
    field = "",
    quoted = false,
    closed = false;
  const input = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n") + "\n";
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (input[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (c === "," || c === "\n") {
      fields.push(field.trim());
      closed = false;
      field = "";
      if (c === "\n") {
        if (fields.length > 1 || fields[0]) rows.push(fields);
        fields = [];
      }
    } else if (closed || (c === '"' && field)) throw Error("Malformed CSV.");
    else if (c === '"') quoted = true;
    else field += c;
    if (fields.length > 8 || rows.length > 2001) throw Error("Unexpected CSV size.");
  }
  if (quoted) throw Error("Unclosed quotation.");
  return rows;
}

function day(value: string) {
  const iso = value.replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, "$3-$1-$2");
  if (
    !/^\d{4}-\d\d-\d\d$/.test(iso) ||
    !Number.isFinite(Date.parse(iso)) ||
    new Date(iso).toISOString().slice(0, 10) !== iso
  )
    throw Error("Invalid statement date.");
  return iso;
}

export function compareStatement(text: string, ledger: LedgerEntry[], ending: string, start: string, end: string) {
  if (!/^\d{4}$/.test(ending) || day(start) > day(end)) throw Error("Check the account and period.");
  const [columns, ...data] = csv(text);
  if (
    !columns ||
    columns.length < 7 ||
    columns.slice(0, 7).join(",") !== header ||
    (columns.length === 8 && columns[7] !== "Reference")
  )
    throw Error("Use the Sapphire sample format.");
  const within = (d: string) => d >= start && d <= end;
  const account = ledger.filter((row) => row.ending === ending);
  const rows = data.flatMap((fields, i) => {
    const [date, posted, , , type, amount, , ref] = fields;
    const line = i + 2;
    if (fields.length !== columns.length || !/^-?\d{1,10}\.\d\d$/.test(amount)) throw Error("Check row " + line);
    if (!within(day(posted)) || type === "Payment") return [];
    const cents = -Number(amount.replace(".", ""));
    if (!cents || day(date) > day(posted)) throw Error("Check row " + line);
    return [{ line, date: day(date), cents, ref }];
  });
  if (!rows.length) throw Error("No non-payment rows in that posting period.");
  const matched = new Set<LedgerEntry>(),
    contested = new Set<LedgerEntry>();
  const missing: number[] = [],
    ambiguous: number[] = [],
    duplicates: string[] = [];
  // Resolve explicit references before considering weaker evidence. Never consume a tie by row order.
  const key = (r: { date: string; cents: number }) => r.date + "/" + r.cents;
  // The ledger can contain both a pending and a posted reference for one purchase.
  // Resolve all reference collisions before matching any of those rows.
  const byReference = new Map<string, LedgerEntry[]>();
  for (const entry of account) {
    for (const ref of new Set(entry.refs)) {
      const entries = byReference.get(ref) ?? [];
      entries.push(entry);
      byReference.set(ref, entries);
    }
  }
  const claims = new Map<LedgerEntry, typeof rows>();
  const references = new Map<string, number[]>();
  const unreferenced = new Map<string, typeof rows>();
  for (const row of rows) {
    if (!row.ref) {
      const group = unreferenced.get(key(row)) ?? [];
      group.push(row);
      unreferenced.set(key(row), group);
      continue;
    }
    const lines = references.get(row.ref) ?? [];
    lines.push(row.line);
    references.set(row.ref, lines);
    for (const entry of byReference.get(row.ref) ?? []) {
      const requests = claims.get(entry) ?? [];
      requests.push(row);
      claims.set(entry, requests);
    }
  }
  for (const lines of references.values()) {
    if (lines.length > 1) duplicates.push("Repeated reference on rows " + lines.join(", "));
  }
  for (const [entry, requests] of claims) {
    const lines = requests.map(r => r.line);
    if (lines.length > 1 && new Set(requests.map(r => r.ref)).size > 1)
      duplicates.push("One ledger entry referenced by rows " + lines.join(", "));
    if (lines.length > 1) contested.add(entry);
  }
  for (const row of rows) {
    if (!row.ref) continue;
    const hits = byReference.get(row.ref) ?? [];
    const sameReference = references.get(row.ref)!;
    if (hits.length > 1) duplicates.push("Check ledger entries for row " + row.line);
    if (hits.length === 1 && claims.get(hits[0])?.length === 1 && key(hits[0]) === key(row)) {
      matched.add(hits[0]);
    } else if (hits.length || sameReference.length > 1 || account.some(r => key(r) === key(row))) {
      ambiguous.push(row.line);
      hits.forEach(r => contested.add(r));
      if (!hits.length) account.filter(r => key(r) === key(row)).forEach(r => contested.add(r));
    } else missing.push(row.line);
  }
  for (const [id, group] of unreferenced) {
    const pool = account.filter(r => !matched.has(r) && key(r) === id);
    const lines = group.map(r => r.line);
    if (pool.length > 1) duplicates.push("Check ledger entries for row " + lines[0]);
    if (group.length > 1 || pool.length > 1 || pool.some(r => contested.has(r))) {
      ambiguous.push(...lines);
      pool.forEach(r => contested.add(r));
    } else if (!pool.length) missing.push(lines[0]);
    else matched.add(pool[0]);
  }
  ambiguous.sort((a, b) => a - b);
  missing.sort((a, b) => a - b);
  const outstanding = account.filter((r) => within(r.date) && !matched.has(r) && !contested.has(r));
  return {
    matched: matched.size,
    missing,
    ambiguous,
    duplicates,
    authorizations: outstanding.filter((r) => r.authorization),
    ledgerOnly: outstanding.filter((r) => !r.authorization),
  };
}
