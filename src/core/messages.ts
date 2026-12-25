export type Request = 'status' | 'toggle' | 'capture';

export interface Reply {
  active: boolean;
  file?: string;
}
