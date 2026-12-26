export type Request = 'status' | 'toggle' | 'capture' | { type: 'insert'; text: string };

export type InsertResult = 'added' | 'already' | 'no-box' | 'too-long' | 'failed';

export interface Reply {
  active: boolean;
  file?: string;
  inserted?: InsertResult;
}
