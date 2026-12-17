import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  formatIstDateTime,
  type MaterialTransactionRecord,
  type PaginatedResponse,
} from '@aiu-pms/shared';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button, Card, Select } from '@/components/ui/primitives';
import { apiRequest } from '@/services/apiClient';

export function MaterialTransactionsPage(): JSX.Element {
  const [page, setPage] = useState(1);
  const [txType, setTxType] = useState('');

  const { data } = useQuery({
    queryKey: ['material-transactions', page, txType],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(page), pageSize: '30' });
      if (txType) p.set('transactionType', txType);
      return apiRequest<PaginatedResponse<MaterialTransactionRecord>>(
        `/material-transactions?${p.toString()}`
      );
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900 dark:text-white">
            Material Transactions Ledger
          </h1>
          <p className="text-xs text-slate-500">
            Immutable history of stock additions, issues, returns, damage, and missing items
          </p>
        </div>
        <div className="w-52">
          <Select
            value={txType}
            onChange={(e) => {
              setTxType(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Transaction Types</option>
            <option value="STOCK_ADDITION">STOCK ADDITION</option>
            <option value="ISSUE">ISSUE</option>
            <option value="RETURN">RETURN</option>
            <option value="DAMAGE">DAMAGE</option>
            <option value="MISSING">MISSING</option>
          </Select>
        </div>
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3">Date & Time (IST)</th>
                <th className="px-4 py-3">Material</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Qty</th>
                <th className="px-4 py-3">Condition</th>
                <th className="px-4 py-3">Participant</th>
                <th className="px-4 py-3">Performed By</th>
                <th className="px-4 py-3">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(data?.items ?? []).map((tx) => (
                <tr key={tx.id}>
                  <td className="px-4 py-3 text-slate-500">{formatIstDateTime(tx.transactionAt)}</td>
                  <td className="px-4 py-3 font-medium">{tx.materialName}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={tx.transactionType} />
                  </td>
                  <td className="px-4 py-3 font-semibold">{tx.quantity}</td>
                  <td className="px-4 py-3">{tx.condition}</td>
                  <td className="px-4 py-3">
                    {tx.participantName ? (
                      <span>
                        {tx.participantName} ({tx.participantCode})
                      </span>
                    ) : (
                      'Central Inventory'
                    )}
                  </td>
                  <td className="px-4 py-3">{tx.performedByName ?? tx.performedBy}</td>
                  <td className="px-4 py-3 text-slate-500">{tx.remarks ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs dark:border-slate-800">
            <span>
              Page {data.page} of {data.totalPages} ({data.total} entries)
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Prev
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= data.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
