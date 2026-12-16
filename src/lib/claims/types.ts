/** Shapes shared by the server tools and the terminal UI. Plain JSON only. */

export type Column = {
  key: string;
  label: string;
  /** Right-aligned, tabular figures, formatted as money unless `percent` or `integer`. */
  numeric?: boolean;
  percent?: boolean;
  integer?: boolean;
  /** Whole dollars, accounting style. For flux tables where cents are noise. */
  whole?: boolean;
  /** Prefix this text cell with another field, set as a mono code (an account number before its name). */
  codeKey?: string;
  /** Identifiers: set in mono. */
  mono?: boolean;
  /** The cell holds a RunStatus and renders as a StatusBadge. */
  status?: boolean;
  /** With `status`: the field whose text replaces the badge's default label. */
  labelKey?: string;
  /** Fixed width in px, for a label column that shouldn't take half the table. */
  width?: number;
};

export type Cell = string | number | boolean | null | undefined;

export type Row = Record<string, Cell> & {
  id: string;
  _flag?: 'danger' | 'warning';
  _emphasis?: boolean;
};

export type Worksheet = {
  title: string;
  columns: Column[];
  rows: Row[];
  metrics?: { label: string; value: number; count?: boolean }[];
  /** Set when the worksheet is a proposed journal entry awaiting approval. */
  proposal?: {
    id: string;
    memo: string;
    reason: string;
    /** Who signs off: shown on the card and in the accept copy. */
    approver: string;
    /** One line under the table while it waits: what accepting does and doesn't do. */
    note: string;
  };
};

/** A citable record: what opens in the drawer when the answer cites its id. */
export type SourceRow = {
  id: string;
  kind: string;
  title: string;
  columns: Column[];
  rows: Row[];
};

/** Events streamed from /api/chat, one JSON object per line. */
export type StreamEvent =
  | { t: 'thinking'; d: string }
  | { t: 'text'; d: string }
  | { t: 'tool'; id: string; name: string; label: string }
  | { t: 'tool_done'; id: string; label: string; summary: string; ms: number; ok: boolean; worksheet?: Worksheet; sources: SourceRow[] }
  | { t: 'history'; messages: unknown[] }
  | { t: 'done'; remaining: number }
  | { t: 'error'; message: string; code?: 'rate_limited' | 'budget' | 'unauthorized' | 'refused' | 'server' };
