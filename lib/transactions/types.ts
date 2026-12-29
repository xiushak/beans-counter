import type { CategoryGroup } from "../reports/category-filters";
import type { RuleCategory } from "../review/merchant-rules";
import type { DeletedTransaction, TransactionDeletion } from "./deletion";
import type { TransactionReimbursement } from "./reimbursement-data";
import type { CategoryOverride } from "./category-overrides";
import type { RefundLink } from "./refund-links";

export const MAX_CATEGORY_LENGTH = 250;

export type TransactionSource = "fixture" | "sheets";

export type TransactionSummary = {
  key: string;
  date: string;
  timeEt?: string;
  card: string;
  cardEnding?: string;
  merchant: string;
  type: string;
  amountMinor: number;
  status?: string;
  category?: string;
  subcategory?: string;
  tags?: string;
};

export type TransactionEditFields = {
  memo: string;
  category: string;
  subcategory: string;
  tags: string;
};

export type TransactionCategoryEditor =
  | { kind: "ready"; transactionId: string; options: RuleCategory[]; override: CategoryOverride; split?: import("./splits").SplitEdit }
  | { kind: "unidentified" | "unavailable" | "connect" };

export type TransactionDetail = TransactionSummary & {
  auditEvents?: import("./timeline").TimelineEvent[];
  manual?: import("../workbook/schema").ManualEntry;
  manualCategories?: RuleCategory[];
  payment?: import("./payment").PaymentEditor;
  refundEditor?: import("./refund-edit").RefundEditor;
  refundLinks?: RefundLink[];
  categoryEditor?: TransactionCategoryEditor;
  reimbursementRelated?: TransactionSummary[];
  reimbursement?: TransactionReimbursement;
  deletion?: TransactionDeletion;
  memo?: string;
  memoUnavailable?: string;
  sources: { label: string; href: string }[];
  editor?: {
    memoKey?: string;
    sheet: string;
    recordId: string;
    identity: string;
    edited: boolean;
    fields: TransactionEditFields;
  };
};

export type TransactionFilters = {
  deleted?: "1";
  q: string;
  month: string;
  from: string;
  to: string;
  card: string[];
  category: string[];
  subcategory: string[];
  child: string[];
  page: number;
};

export type TransactionList = {
  manualCategories?: RuleCategory[];
  previous?: import("./month-settlement").MonthPreview;
  coverage?: ReturnType<typeof import("./coverage").coverageFor>;
  candidates?: (TransactionSummary & import("./payment").Settlement)[];
  source: TransactionSource;
  items: TransactionSummary[];
  deletedItems?: DeletedTransaction[];
  total: number;
  page: number;
  pageCount: number;
  cards: string[];
  categories: string[];
  subcategories: string[];
  groups: CategoryGroup[];
};
