import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  ALLOWED_CORRECTION_FIELDS,
  ROLES,
  formatIstDateTime,
  type CorrectionRequestRecord,
  type PaginatedResponse,
  type ParticipantRecord,
} from '@aiu-pms/shared';
import { StatusBadge } from '@/components/common/StatusBadge';
import {
  Button,
  Card,
  Input,
  Label,
  Modal,
  Select,
  Textarea,
} from '@/components/ui/primitives';
import { apiRequest } from '@/services/apiClient';
import { useAuthStore } from '@/stores/authStore';

export function CorrectionsPage(): JSX.Element {
  const user = useAuthStore((s) => s.user);
  const isAdmin = user?.role === ROLES.ADMIN;
  const qc = useQueryClient();

  const [statusFilter, setStatusFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<CorrectionRequestRecord | null>(null);
  const [adminRemarks, setAdminRemarks] = useState('');

  const [form, setForm] = useState({
    participantId: '',
    fieldName: 'fullName' as (typeof ALLOWED_CORRECTION_FIELDS)[number],
    requestedValue: '',
    reason: '',
  });

  const { data: requests = [] } = useQuery({
    queryKey: ['corrections', statusFilter],
    queryFn: () =>
      apiRequest<CorrectionRequestRecord[]>(
        `/corrections${statusFilter ? `?status=${statusFilter}` : ''}`
      ),
  });

  const { data: participantsData } = useQuery({
    queryKey: ['participants', 'for-corrections'],
    enabled: !isAdmin || createOpen,
    queryFn: () => apiRequest<PaginatedResponse<ParticipantRecord>>('/participants?pageSize=200'),
  });

  const createMutation = useMutation({
    mutationFn: () => apiRequest('/corrections', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['corrections'] });
      toast.success('Correction request submitted');
      setCreateOpen(false);
      setForm({ participantId: '', fieldName: 'fullName', requestedValue: '', reason: '' });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Submission failed'),
  });

  const reviewMutation = useMutation({
    mutationFn: (decision: 'APPROVED' | 'REJECTED') =>
      apiRequest(`/corrections/${reviewTarget!.id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, adminRemarks: adminRemarks.trim() || null }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['corrections'] });
      qc.invalidateQueries({ queryKey: ['participants'] });
      toast.success('Correction request reviewed');
      setReviewTarget(null);
      setAdminRemarks('');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Review failed'),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900 dark:text-white">
            Correction Requests
          </h1>
          <p className="text-xs text-slate-500">
            {isAdmin
              ? 'Review and approve or reject supervisor correction requests'
              : 'Request administrative corrections for locked participant records'}
          </p>
        </div>
        <div className="flex gap-2">
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-40"
          >
            <option value="">All Statuses</option>
            <option value="PENDING">PENDING</option>
            <option value="APPROVED">APPROVED</option>
            <option value="REJECTED">REJECTED</option>
          </Select>
          {!isAdmin && (
            <Button variant="accent" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> New Request
            </Button>
          )}
        </div>
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3">Participant</th>
                <th className="px-4 py-3">Field</th>
                <th className="px-4 py-3">Existing → Requested</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Requested (IST)</th>
                <th className="px-4 py-3">Status</th>
                {isAdmin && <th className="px-4 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {requests.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium">{r.participantName}</p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {r.participantCode} • {r.universityName}
                    </p>
                  </td>
                  <td className="px-4 py-3 font-mono">{r.fieldName}</td>
                  <td className="px-4 py-3">
                    <span className="line-through text-slate-400">{r.existingValue || '—'}</span>{' '}
                    <span className="font-semibold text-[#F97316]">→ {r.requestedValue}</span>
                  </td>
                  <td className="px-4 py-3 max-w-xs">{r.reason}</td>
                  <td className="px-4 py-3 text-slate-500">{formatIstDateTime(r.requestedAt)}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={r.status} />
                  </td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-right">
                      {r.status === 'PENDING' ? (
                        <Button variant="outline" size="sm" onClick={() => setReviewTarget(r)}>
                          Review
                        </Button>
                      ) : (
                        <span className="text-slate-400">{r.adminRemarks || 'Reviewed'}</span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Supervisor New Correction Request */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Submit Correction Request">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label required>Participant</Label>
            <Select
              value={form.participantId}
              onChange={(e) => setForm({ ...form, participantId: e.target.value })}
              required
            >
              <option value="">Select participant...</option>
              {(participantsData?.items ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.participantCode} — {p.fullName}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label required>Field</Label>
            <Select
              value={form.fieldName}
              onChange={(e) =>
                setForm({
                  ...form,
                  fieldName: e.target.value as (typeof ALLOWED_CORRECTION_FIELDS)[number],
                })
              }
            >
              {ALLOWED_CORRECTION_FIELDS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label required>Requested New Value</Label>
            <Input
              value={form.requestedValue}
              onChange={(e) => setForm({ ...form, requestedValue: e.target.value })}
              required
            />
          </div>
          <div>
            <Label required>Reason</Label>
            <Textarea
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              minLength={5}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="accent" disabled={createMutation.isPending}>
              Submit Request
            </Button>
          </div>
        </form>
      </Modal>

      {/* Admin Review Modal */}
      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title="Review Correction Request"
        subtitle={`${reviewTarget?.participantName} (${reviewTarget?.participantCode})`}
      >
        {reviewTarget && (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
              <p>
                Field: <strong className="font-mono">{reviewTarget.fieldName}</strong>
              </p>
              <p className="mt-1">
                Existing Value: <strong>{reviewTarget.existingValue || '—'}</strong>
              </p>
              <p className="mt-1">
                Requested Value:{' '}
                <strong className="text-[#F97316]">{reviewTarget.requestedValue}</strong>
              </p>
              <p className="mt-1">Reason: {reviewTarget.reason}</p>
            </div>
            <div>
              <Label>Admin Remarks</Label>
              <Textarea
                value={adminRemarks}
                onChange={(e) => setAdminRemarks(e.target.value)}
                placeholder="Optional approval/rejection remarks..."
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="danger"
                onClick={() => reviewMutation.mutate('REJECTED')}
                disabled={reviewMutation.isPending}
              >
                <X className="h-3.5 w-3.5" /> Reject
              </Button>
              <Button
                variant="success"
                onClick={() => reviewMutation.mutate('APPROVED')}
                disabled={reviewMutation.isPending}
              >
                <Check className="h-3.5 w-3.5" /> Approve & Apply
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
