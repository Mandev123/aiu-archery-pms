import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  formatIstDateTime,
  type AuditLogRecord,
  type PaginatedResponse,
} from '@aiu-pms/shared';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button, Card, Input, Select } from '@/components/ui/primitives';
import { apiRequest } from '@/services/apiClient';

export function AuditLogsPage(): JSX.Element {
  const [page, setPage] = useState(1);
  const [entityType, setEntityType] = useState('');
  const [action, setAction] = useState('');

  const { data } = useQuery({
    queryKey: ['audit-logs', page, entityType, action],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(page), pageSize: '40' });
      if (entityType) p.set('entityType', entityType);
      if (action) p.set('action', action);
      return apiRequest<PaginatedResponse<AuditLogRecord>>(`/audit-logs?${p.toString()}`);
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-slate-900 dark:text-white">
          System Audit Logs
        </h1>
        <p className="text-xs text-slate-500">
          Append-only tamper-protected log of all administrative and supervisor operations
        </p>
      </div>

      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select
            value={entityType}
            onChange={(e) => {
              setEntityType(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Entities</option>
            <option value="participant">Participant</option>
            <option value="university">University</option>
            <option value="user">User</option>
            <option value="accommodation_allocation">Accommodation</option>
            <option value="stay_record">Check-in / Check-out</option>
            <option value="material_transaction">Material Transaction</option>
            <option value="correction_request">Correction Request</option>
          </Select>
          <Input
            placeholder="Filter by exact action (e.g. PARTICIPANT_CREATED)"
            value={action}
            onChange={(e) => {
              setAction(e.target.value.toUpperCase());
              setPage(1);
            }}
          />
        </div>
      </Card>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3">Timestamp (IST)</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">Operation ID</th>
                <th className="px-4 py-3">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(data?.items ?? []).map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-3 text-slate-500">{formatIstDateTime(log.createdAt)}</td>
                  <td className="px-4 py-3 font-semibold">{log.action}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={log.userRole} />
                  </td>
                  <td className="px-4 py-3">
                    {log.entityType} <span className="font-mono text-slate-400">({log.entityId.slice(0, 8)}…)</span>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                    {log.operationId.slice(0, 12)}…
                  </td>
                  <td className="px-4 py-3 text-slate-500">{log.reason ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs dark:border-slate-800">
            <span>
              Page {data.page} of {data.totalPages} ({data.total} logs)
            </span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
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
