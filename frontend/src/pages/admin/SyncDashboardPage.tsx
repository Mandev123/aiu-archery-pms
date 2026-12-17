import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Cloud, Database, Download, RefreshCw, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import {
  formatIstDateTime,
  type SyncConflictRecord,
  type SyncStatusSummary,
} from '@aiu-pms/shared';
import { StatCard, StatusBadge } from '@/components/common/StatusBadge';
import { Button, Card, CardHeader, Label, Modal, Textarea } from '@/components/ui/primitives';
import { apiDownloadBlob, apiRequest } from '@/services/apiClient';

export function SyncDashboardPage(): JSX.Element {
  const qc = useQueryClient();
  const [conflictTarget, setConflictTarget] = useState<SyncConflictRecord | null>(null);
  const [notes, setNotes] = useState('');

  const { data: status, refetch } = useQuery({
    queryKey: ['sync-status'],
    queryFn: () => apiRequest<SyncStatusSummary>('/sync/status'),
  });

  const syncNowMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ processed: number; synced: number; conflicts: number; failed: number }>(
        '/sync/run',
        { method: 'POST' }
      ),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['sync-status'] });
      toast.info(
        `Sync processed ${res.processed}: ${res.synced} synced, ${res.conflicts} conflicts, ${res.failed} failed`
      );
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Sync failed'),
  });

  const retryMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ processed: number; synced: number; conflicts: number; failed: number }>(
        '/sync/retry-failed',
        { method: 'POST' }
      ),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['sync-status'] });
      toast.info(`Retried ${res.processed}: ${res.synced} synced, ${res.failed} failed`);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Retry failed'),
  });

  const resolveMutation = useMutation({
    mutationFn: (resolution: 'RESOLVED_LOCAL' | 'RESOLVED_CLOUD') =>
      apiRequest(`/sync/conflicts/${conflictTarget!.id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ resolution, resolutionNotes: notes.trim() }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['sync-status'] });
      toast.success('Conflict resolved');
      setConflictTarget(null);
      setNotes('');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Resolution failed'),
  });

  const handleDownloadBackup = async () => {
    try {
      const { blob, filename } = await apiDownloadBlob('/sync/backup');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('SQLite database backup downloaded');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Backup download failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900 dark:text-white">
            Database Synchronization & Conflict Resolution
          </h1>
          <p className="text-xs text-slate-500">
            Monitor SQLite outbox queue, Firebase Cloud Firestore connectivity, and resolve conflicts
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={handleDownloadBackup}>
            <Download className="h-4 w-4" /> Download SQLite Backup
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => retryMutation.mutate()}
            disabled={retryMutation.isPending}
          >
            <RotateCcw className="h-4 w-4" /> Retry Failed
          </Button>
          <Button
            variant="accent"
            size="sm"
            onClick={() => syncNowMutation.mutate()}
            disabled={syncNowMutation.isPending}
          >
            <RefreshCw className="h-4 w-4" /> Synchronize Now
          </Button>
        </div>
      </div>

      {status && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Local SQLite Server"
              value={status.localDbConnected ? 'Connected' : 'Disconnected'}
              sublabel={`Mode: ${status.deploymentMode.toUpperCase()} • Authority: ${status.allocationAuthority}`}
              icon={<Database className="h-5 w-5" />}
              tone={status.localDbConnected ? 'success' : 'danger'}
            />
            <StatCard
              label="Firebase Cloud Connection"
              value={status.firebaseConnected ? 'Connected' : 'Unconfigured / Offline'}
              sublabel={`Last sync: ${formatIstDateTime(status.lastSuccessfulSyncAt)}`}
              icon={<Cloud className="h-5 w-5" />}
              tone={status.firebaseConnected ? 'success' : 'warning'}
            />
            <StatCard
              label="Queue (Pending / Failed)"
              value={`${status.pendingCount} / ${status.failedCount}`}
              sublabel={`${status.syncedCount} record(s) synced`}
              icon={<RefreshCw className="h-5 w-5" />}
            />
            <StatCard
              label="Open Conflicts"
              value={status.conflictCount}
              sublabel="Requires administrator resolution"
              icon={<AlertTriangle className="h-5 w-5" />}
              tone={status.conflictCount > 0 ? 'danger' : 'success'}
            />
          </div>

          {status.openConflicts.length > 0 && (
            <Card>
              <CardHeader
                title="Open Synchronization Conflicts"
                description="Version mismatches detected during synchronization; no blind overwrite applied."
              />
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {status.openConflicts.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="text-xs">
                      <p className="font-semibold">
                        {c.entityType} ({c.entityId})
                      </p>
                      <p className="text-slate-500">
                        Local v{c.localVersion} vs Cloud v{c.cloudVersion} •{' '}
                        {formatIstDateTime(c.createdAt)}
                      </p>
                    </div>
                    <Button variant="danger" size="sm" onClick={() => setConflictTarget(c)}>
                      Review & Resolve
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card>
            <CardHeader
              title="Synchronization Outbox History"
              action={
                <Button variant="ghost" size="sm" onClick={() => refetch()}>
                  <RefreshCw className="h-4 w-4" />
                </Button>
              }
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3">Operation ID</th>
                    <th className="px-4 py-3">Entity</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Version</th>
                    <th className="px-4 py-3">Retries</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Error Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {status.recentQueue.map((q) => (
                    <tr key={q.operationId}>
                      <td className="px-4 py-3 font-mono">{q.operationId.slice(0, 10)}…</td>
                      <td className="px-4 py-3">
                        {q.entityType} ({q.entityId.slice(0, 8)}…)
                      </td>
                      <td className="px-4 py-3">{q.operationType}</td>
                      <td className="px-4 py-3">
                        v{q.recordVersion} (base v{q.baseVersion})
                      </td>
                      <td className="px-4 py-3">{q.retryCount}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={q.status} />
                      </td>
                      <td className="px-4 py-3 text-[#DC2626]">{q.errorDetails ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      <Modal
        open={Boolean(conflictTarget)}
        onClose={() => setConflictTarget(null)}
        title="Resolve Synchronization Conflict"
        maxWidth="max-w-3xl"
      >
        {conflictTarget && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-1 font-semibold">Local Payload (v{conflictTarget.localVersion})</p>
                <pre className="max-h-56 overflow-auto rounded-lg bg-slate-100 p-3 text-[11px] dark:bg-slate-800">
                  {JSON.stringify(JSON.parse(conflictTarget.localPayload), null, 2)}
                </pre>
              </div>
              <div>
                <p className="mb-1 font-semibold">Cloud Payload (v{conflictTarget.cloudVersion})</p>
                <pre className="max-h-56 overflow-auto rounded-lg bg-slate-100 p-3 text-[11px] dark:bg-slate-800">
                  {JSON.stringify(JSON.parse(conflictTarget.cloudPayload), null, 2)}
                </pre>
              </div>
            </div>
            <div>
              <Label required>Resolution Notes</Label>
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Explain why local or cloud version was chosen..."
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                disabled={notes.trim().length < 3 || resolveMutation.isPending}
                onClick={() => resolveMutation.mutate('RESOLVED_CLOUD')}
              >
                Keep Cloud Version
              </Button>
              <Button
                variant="accent"
                disabled={notes.trim().length < 3 || resolveMutation.isPending}
                onClick={() => resolveMutation.mutate('RESOLVED_LOCAL')}
              >
                Accept Local Version
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
