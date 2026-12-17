import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { History, KeyRound, Plus, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import {
  formatIstDateTime,
  type AuditLogRecord,
  type PaginatedResponse,
  type UniversityRecord,
  type UserRecord,
} from '@aiu-pms/shared';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button, Card, Input, Label, Modal, Select, Skeleton } from '@/components/ui/primitives';
import { apiRequest } from '@/services/apiClient';

export function SupervisorsPage(): JSX.Element {
  const qc = useQueryClient();
  const [univFilter, setUnivFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<UserRecord | null>(null);
  const [activityTarget, setActivityTarget] = useState<UserRecord | null>(null);

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    contactNumber: '',
    universityId: '',
    password: '',
  });
  const [newPassword, setNewPassword] = useState('');

  const { data: supervisors = [], isLoading } = useQuery({
    queryKey: ['supervisors', univFilter],
    queryFn: () =>
      apiRequest<UserRecord[]>(
        `/supervisors${univFilter ? `?universityId=${encodeURIComponent(univFilter)}` : ''}`
      ),
  });

  const { data: universities = [] } = useQuery({
    queryKey: ['universities', 'active'],
    queryFn: () => apiRequest<UniversityRecord[]>('/universities?activeOnly=true'),
  });

  const { data: activityLogs } = useQuery({
    queryKey: ['supervisor-activity', activityTarget?.id],
    enabled: Boolean(activityTarget),
    queryFn: () =>
      apiRequest<PaginatedResponse<AuditLogRecord>>(`/supervisors/${activityTarget!.id}/activity`),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest('/supervisors', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          password: form.password.trim() || undefined,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['supervisors'] });
      toast.success('Supervisor account created');
      setCreateOpen(false);
      setForm({ fullName: '', email: '', contactNumber: '', universityId: '', password: '' });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Creation failed'),
  });

  const toggleMutation = useMutation({
    mutationFn: (s: UserRecord) =>
      apiRequest(`/supervisors/${s.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !s.isActive }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['supervisors'] });
      toast.success('Supervisor status updated');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Update failed'),
  });

  const reassignMutation = useMutation({
    mutationFn: ({ id, universityId }: { id: string; universityId: string }) =>
      apiRequest(`/supervisors/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ universityId }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['supervisors'] });
      toast.success('Assigned university updated');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Update failed'),
  });

  const resetPwdMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/supervisors/${resetTarget!.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: newPassword.trim() || undefined }),
      }),
    onSuccess: () => {
      toast.success('Password reset processed');
      setResetTarget(null);
      setNewPassword('');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Reset failed'),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900 dark:text-white">
            Supervisor Accounts
          </h1>
          <p className="text-xs text-slate-500">
            Create university-scoped supervisor accounts, assign universities, and manage access
          </p>
        </div>
        <Button variant="accent" size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" /> Create Supervisor
        </Button>
      </div>

      <Card className="p-4">
        <div className="max-w-sm">
          <Label>Filter by University</Label>
          <Select value={univFilter} onChange={(e) => setUnivFilter(e.target.value)}>
            <option value="">All Universities</option>
            {universities.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName} ({u.code})
              </option>
            ))}
          </Select>
        </div>
      </Card>

      <Card>
        {isLoading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : supervisors.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            <ShieldCheck className="mx-auto mb-2 h-8 w-8 text-slate-400" />
            No supervisor accounts found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3">Supervisor</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Assigned University</th>
                  <th className="px-4 py-3">Last Login (IST)</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {supervisors.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium">{s.fullName}</p>
                      <p className="text-xs text-slate-500">{s.email}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">{s.contactNumber}</td>
                    <td className="px-4 py-3">
                      <Select
                        value={s.universityId ?? ''}
                        onChange={(e) =>
                          reassignMutation.mutate({ id: s.id, universityId: e.target.value })
                        }
                        className="h-8 text-xs"
                      >
                        <option value="" disabled>
                          Unassigned — Select University...
                        </option>
                        {universities.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.fullName}
                          </option>
                        ))}
                      </Select>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatIstDateTime(s.lastLoginAt)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={s.isActive ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setActivityTarget(s)}
                          title="View activity"
                        >
                          <History className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setResetTarget(s)}
                          title="Reset password"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => toggleMutation.mutate(s)}
                        >
                          {s.isActive ? 'Deactivate' : 'Activate'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Create Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Supervisor Account"
        subtitle="Passwords are never stored in plaintext or displayed after creation."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label required>Full Name</Label>
            <Input
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              required
            />
          </div>
          <div>
            <Label required>Email Address</Label>
            <Input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
            />
          </div>
          <div>
            <Label required>Contact Number</Label>
            <Input
              value={form.contactNumber}
              onChange={(e) => setForm({ ...form, contactNumber: e.target.value })}
              placeholder="+91-9876543210"
              required
            />
          </div>
          <div>
            <Label required>Assigned University</Label>
            <Select
              value={form.universityId}
              onChange={(e) => setForm({ ...form, universityId: e.target.value })}
              required
            >
              <option value="">Select university...</option>
              {universities.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} ({u.code})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Initial Password (required for local campus mode; optional for Firebase reset link)</Label>
            <Input
              type="password"
              minLength={8}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Minimum 8 characters"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Creating...' : 'Create Supervisor'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={`Reset Password — ${resetTarget?.fullName ?? ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            resetPwdMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label>New Password (leave empty to trigger Firebase reset link if configured)</Label>
            <Input
              type="password"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 8 characters"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setResetTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={resetPwdMutation.isPending}>
              Confirm Reset
            </Button>
          </div>
        </form>
      </Modal>

      {/* Activity Modal */}
      <Modal
        open={Boolean(activityTarget)}
        onClose={() => setActivityTarget(null)}
        title={`Activity — ${activityTarget?.fullName ?? ''}`}
        maxWidth="max-w-2xl"
      >
        <div className="max-h-80 space-y-2 overflow-y-auto">
          {!activityLogs || activityLogs.items.length === 0 ? (
            <p className="text-xs text-slate-500">No activity recorded for this supervisor yet.</p>
          ) : (
            activityLogs.items.map((a) => (
              <div key={a.id} className="rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-800">
                <div className="flex justify-between">
                  <span className="font-semibold">{a.action}</span>
                  <span className="text-slate-400">{formatIstDateTime(a.createdAt)}</span>
                </div>
                <p className="text-slate-500">
                  {a.entityType} • {a.entityId}
                </p>
              </div>
            ))
          )}
        </div>
      </Modal>
    </div>
  );
}
