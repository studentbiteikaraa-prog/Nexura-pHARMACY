import type { ReactNode } from 'react';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { TableSkeleton } from '@/components/ui/skeleton';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'start' | 'end';
  render: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onClearFilters?: () => void;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading,
  error,
  onRetry,
  onClearFilters,
}: DataTableProps<T>) {
  if (loading) return <TableSkeleton rows={5} />;
  if (error) return <ErrorState description={error} onRetry={onRetry} />;
  if (rows.length === 0) {
    return (
      <EmptyState onAction={onClearFilters} actionLabel={onClearFilters ? 'Reset' : undefined} />
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
      <table className="w-full border-collapse text-[13px]">
        <thead>
          <tr className="border-b bg-muted text-muted-foreground">
            {columns.map((col) => (
              <th
                key={col.key}
                className={`whitespace-nowrap px-3.5 py-2.5 text-xs font-semibold ${
                  col.align === 'end' ? 'text-end' : 'text-start'
                }`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row) => (
            <tr key={rowKey(row)} className="hover:bg-slate-50/80">
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`px-3.5 py-2.5 align-middle ${
                    col.align === 'end' ? 'text-end' : 'text-start'
                  }`}
                >
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
