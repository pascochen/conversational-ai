/** Who in the office picks up each tool. Purely theatre: the tools run on the server. */
export type Coworker = {
  id: string;
  name: string;
  desk: string;
  tool: string;
  row: 'back' | 'front';
  x: number;
  skin: string;
  hair: string;
  hairStyle: 'part' | 'crop' | 'bob' | 'bald' | 'curly';
  shirt: string;
  tie?: string;
  glasses?: boolean;
  headset?: boolean;
};

export const COWORKERS: Coworker[] = [
  { id: 'marge', name: 'Marge', desk: 'Controller', tool: 'close_status', row: 'back', x: 170, skin: '#e8c4a6', hair: '#7b4a2a', hairStyle: 'bob', shirt: '#c9d6e6', headset: true },
  { id: 'hal', name: 'Hal', desk: 'General ledger', tool: 'trial_balance', row: 'back', x: 1060, skin: '#d9a982', hair: '#2b2523', hairStyle: 'part', shirt: '#f2efe6', tie: '#7c2f2b' },
  { id: 'sam', name: 'Sam', desk: 'General ledger', tool: 'draft_journal_entry', row: 'back', x: 1290, skin: '#8d5a3b', hair: '#1d1714', hairStyle: 'crop', shirt: '#dfe7d8' },
  { id: 'ines', name: 'Ines', desk: 'FP&A', tool: 'variance_report', row: 'front', x: 300, skin: '#c58d66', hair: '#1f1a17', hairStyle: 'curly', shirt: '#e9d8c4', glasses: true },
  { id: 'dev', name: 'Dev', desk: 'Treasury', tool: 'reconcile_bank', row: 'front', x: 590, skin: '#e2b896', hair: '#3a2a20', hairStyle: 'part', shirt: '#f4f1ea', tie: '#8b6a2e', glasses: true },
  { id: 'ruth', name: 'Ruth', desk: 'Accounts payable', tool: 'search_ledger', row: 'front', x: 870, skin: '#f0cfb4', hair: '#a8743f', hairStyle: 'bob', shirt: '#cdd9ea' },
  { id: 'walt', name: 'Walt', desk: 'Shipping & accruals', tool: 'review_accruals', row: 'front', x: 1150, skin: '#dcae8c', hair: '#8f8a84', hairStyle: 'bald', shirt: '#d7e2f0', tie: '#2f4a6b' },
];

export const coworkerForTool = (tool: string) => COWORKERS.find((c) => c.tool === tool);
