export const PAGE_SIZE = 20;

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export const toPage = <T>(items: T[], total: number, page: number): Page<T> => ({ items, page, pageSize: PAGE_SIZE, total });
