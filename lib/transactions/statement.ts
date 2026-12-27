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
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const id = row.ref ? "ref:" + row.ref : key(row);
    const group = groups.get(id) ?? [];
    group.push(row);
    groups.set(id, group);
  }
  for (const group of [...groups.values()].sort((a, b) => Number(!!b[0].ref) - Number(!!a[0].ref))) {
    const first = group[0];
    const pool = account.filter((r) => !matched.has(r) && key(r) === key(first));
    const candidates = first.ref ? pool.filter((r) => r.refs.includes(first.ref)) : pool;
    const lines = group.map((r) => r.line);
    if (first.ref && group.length > 1) duplicates.push("Repeated reference on rows " + lines.join(", "));
    if (candidates.length > 1) duplicates.push("Check ledger entries for row " + first.line);
    if (
      group.length > 1 ||
      candidates.length > 1 ||
      candidates.some((r) => contested.has(r)) ||
      (first.ref && !candidates.length && (pool.length || account.some((r) => r.refs.includes(first.ref))))
    ) {
      ambiguous.push(...lines);
      pool.forEach((row) => contested.add(row));
    } else if (!candidates.length) missing.push(first.line);
    else matched.add(candidates[0]);
  }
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
