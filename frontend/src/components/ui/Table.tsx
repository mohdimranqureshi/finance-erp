import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './Button';
import { Checkbox } from './fields';
import { Empty, Spinner } from './feedback';
import { cn } from './cn';

export interface Column<T> {
  title?: ReactNode;
  dataIndex?: keyof T & string;
  key?: string;
  /** Called with (cell value, record, row index). */
  render?: (value: any, record: T, index: number) => ReactNode; // eslint-disable-line @typescript-eslint/no-explicit-any
  align?: 'left' | 'right' | 'center';
  width?: number | string;
  className?: string;
}

export interface TableProps<T> {
  columns: Column<T>[];
  dataSource?: T[];
  rowKey?: keyof T & string | ((record: T, index: number) => string | number);
  /** false hides paging; otherwise client-side paging with the given page size. */
  pagination?: false | { pageSize?: number; hideOnSinglePage?: boolean };
  locale?: { emptyText?: ReactNode };
  loading?: boolean;
  size?: 'small' | 'middle';
  rowSelection?: {
    selectedRowKeys: (string | number)[];
    onChange: (keys: (string | number)[], rows: T[]) => void;
    getCheckboxProps?: (record: T) => { disabled?: boolean };
  };
  /** Return <Table.Summary.Row> elements to render in the table footer. */
  summary?: () => ReactNode;
  rowClassName?: (record: T, index: number) => string;
  className?: string;
}

const ALIGN = { left: 'text-left', right: 'text-right', center: 'text-center' };

export function Table<T extends object>({
  columns, dataSource: source, rowKey = 'id' as keyof T & string, pagination, locale, loading, size = 'middle', rowSelection, summary, rowClassName, className,
}: TableProps<T>) {
  const dataSource = source ?? [];
  const pageSize = pagination === false ? Infinity : pagination?.pageSize ?? 10;
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(dataSource.length / pageSize));
  useEffect(() => { if (page > pages) setPage(pages); }, [page, pages]);

  const start = pagination === false ? 0 : (page - 1) * pageSize;
  const rows = pagination === false ? dataSource : dataSource.slice(start, start + pageSize);
  const keyOf = (r: T, i: number) => typeof rowKey === 'function' ? rowKey(r, i) : (r[rowKey] as unknown as string | number);
  const showPager = pagination !== false && !(pagination?.hideOnSinglePage && pages <= 1) && dataSource.length > pageSize;
  const pad = size === 'small' ? 'px-4 py-2.5' : 'px-5 py-3.5';

  const selectable = rows.filter(r => !rowSelection?.getCheckboxProps?.(r).disabled);
  const selected = new Set(rowSelection?.selectedRowKeys ?? []);
  const allSelected = selectable.length > 0 && selectable.every((r, i) => selected.has(keyOf(r, i)));
  const toggle = (r: T, i: number, on: boolean) => {
    if (!rowSelection) return;
    const k = keyOf(r, i), next = new Set(selected);
    if (on) next.add(k); else next.delete(k);
    rowSelection.onChange([...next], dataSource.filter((x, j) => next.has(keyOf(x, j))));
  };
  const toggleAll = (on: boolean) => {
    if (!rowSelection) return;
    const next = new Set(selected);
    selectable.forEach((r, i) => { if (on) next.add(keyOf(r, i)); else next.delete(keyOf(r, i)); });
    rowSelection.onChange([...next], dataSource.filter((x, j) => next.has(keyOf(x, j))));
  };

  return <div className={cn('overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800', className)}>
    <div className="custom-scrollbar max-w-full overflow-x-auto">
      <table className="min-w-full text-left text-theme-sm">
        <thead className="border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-white/[0.03]">
          <tr>
            {rowSelection && <th className={cn(pad, 'w-10')}><Checkbox checked={allSelected} onChange={toggleAll} /></th>}
            {columns.map((c, i) => <th key={c.key ?? c.dataIndex ?? i} style={{ width: c.width }}
              className={cn(pad, 'whitespace-nowrap text-theme-xs font-medium text-gray-500 dark:text-gray-400', ALIGN[c.align ?? 'left'], c.className)}>{c.title}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
          {rows.map((r, i) => {
            const k = keyOf(r, start + i);
            return <tr key={k} className={cn('hover:bg-gray-50 dark:hover:bg-white/[0.02]', rowClassName?.(r, start + i))}>
              {rowSelection && <td className={pad}>
                <Checkbox checked={selected.has(k)} disabled={rowSelection.getCheckboxProps?.(r).disabled} onChange={on => toggle(r, start + i, on)} />
              </td>}
              {columns.map((c, j) => {
                const value = c.dataIndex ? r[c.dataIndex] : undefined;
                return <td key={c.key ?? c.dataIndex ?? j} className={cn(pad, 'text-gray-700 dark:text-gray-400', ALIGN[c.align ?? 'left'], c.className)}>
                  {c.render ? c.render(value, r, start + i) : (value as ReactNode)}
                </td>;
              })}
            </tr>;
          })}
          {!rows.length && <tr><td colSpan={columns.length + (rowSelection ? 1 : 0)}>
            {loading ? <div className="flex justify-center py-10"><Spinner /></div> : <Empty description={locale?.emptyText ?? 'No data'} />}
          </td></tr>}
        </tbody>
        {summary && <tfoot className="border-t border-gray-200 bg-gray-50 font-medium text-gray-800 dark:border-gray-800 dark:bg-white/[0.03] dark:text-white/90">{summary()}</tfoot>}
      </table>
    </div>
    {showPager && <div className="flex items-center justify-between border-t border-gray-200 px-5 py-3 text-theme-sm text-gray-500 dark:border-gray-800 dark:text-gray-400">
      <span>Showing {start + 1}–{Math.min(start + pageSize, dataSource.length)} of {dataSource.length}</span>
      <div className="flex items-center gap-2">
        <Button size="sm" aria-label="Previous page" icon={<ChevronLeft className="size-4" />} disabled={page <= 1} onClick={() => setPage(page - 1)} />
        <span>Page {page} of {pages}</span>
        <Button size="sm" aria-label="Next page" icon={<ChevronRight className="size-4" />} disabled={page >= pages} onClick={() => setPage(page + 1)} />
      </div>
    </div>}
  </div>;
}

function SummaryRow({ children }: { children: ReactNode }) { return <tr>{children}</tr>; }
function SummaryCell({ children, align = 'left', colSpan }: { children?: ReactNode; align?: 'left' | 'right' | 'center'; colSpan?: number; index?: number }) {
  return <td colSpan={colSpan} className={cn('px-5 py-3.5', ALIGN[align])}>{children}</td>;
}
/** Footer helpers: <Table.Summary.Row><Table.Summary.Cell>…</Table.Summary.Cell></Table.Summary.Row> */
Table.Summary = Object.assign(({ children }: { children: ReactNode }) => <>{children}</>, { Row: SummaryRow, Cell: SummaryCell });
