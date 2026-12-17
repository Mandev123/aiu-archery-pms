import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Download, Edit2, Plus, Search, ShieldCheck, Users } from 'lucide-react';
import { toast } from 'sonner';
import {
  UNIVERSITY_REGISTRATION_STATUSES,
  sanitizeCsvCell,
  type PaginatedResponse,
  type ParticipantRecord,
  type UniversityRecord,
  type UserRecord,
} from '@aiu-pms/shared';
import { StatusBadge } from '@/components/common/StatusBadge';
import {
  Button,
  Card,
  Input,
  Label,
  Modal,
  Select,
  Skeleton,
  Textarea,
} from '@/components/ui/primitives';
import { apiRequest } from '@/services/apiClient';

interface UnivFormState {
  code: string;
  fullName: string;
  shortName: string;
  state: string;
  city: string;
  officialEmail: string;
  contactNumber: string;
  teamManagerName: string;
  teamManagerContact: string;
  expectedParticipants: number;
  registrationStatus: 'PENDING' | 'CONFIRMED' | 'COMPLETED';
  remarks: string;
}

const EMPTY_FORM: UnivFormState = {
  code: '',
  fullName: '',
  shortName: '',
  state: '',
  city: '',
  officialEmail: '',
  contactNumber: '',
  teamManagerName: '',
  teamManagerContact: '',
  expectedParticipants: 0,
  registrationStatus: 'PENDING',
  remarks: '',
};

export function UniversitiesPage(): JSX.Element {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingUniv, setEditingUniv] = useState<UniversityRecord | null>(null);
  const [form, setForm] = useState<UnivFormState>(EMPTY_FORM);
  const [viewUniv, setViewUniv] = useState<UniversityRecord | null>(null);

  const { data: universities = [], isLoading } = useQuery({
    queryKey: ['universities', search, stateFilter],
    queryFn: () => {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (stateFilter) params.set('state', stateFilter);
      return apiRequest<UniversityRecord[]>(`/universities?${params.toString()}`);
    },
  });

  const { data: univParticipants } = useQuery({
    queryKey: ['univ-participants', viewUniv?.id],
    enabled: Boolean(viewUniv),
    queryFn: () =>
      apiRequest<PaginatedResponse<ParticipantRecord>>(
        `/universities/${viewUniv!.id}/participants?pageSize=200`
      ),
  });

  const { data: univSupervisors = [] } = useQuery({
    queryKey: ['univ-supervisors', viewUniv?.id],
    enabled: Boolean(viewUniv),
    queryFn: () => apiRequest<UserRecord[]>(`/universities/${viewUniv!.id}/supervisors`),
  });

  const statesList = useMemo(
    () => Array.from(new Set(universities.map((u) => u.state))).sort(),
    [universities]
  );

  const saveMutation = useMutation({
    mutationFn: (payload: UnivFormState) =>
      editingUniv
        ? apiRequest<UniversityRecord>(`/universities/${editingUniv.id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
        : apiRequest<UniversityRecord>('/universities', {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['universities'] });
      toast.success(editingUniv ? 'University updated' : 'University created');
      setFormOpen(false);
      setEditingUniv(null);
      setForm(EMPTY_FORM);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Save failed'),
  });

  const toggleActiveMutation = useMutation({
    mutationFn: (u: UniversityRecord) =>
      apiRequest<UniversityRecord>(`/universities/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !u.isActive }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['universities'] });
      toast.success('University status updated');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to update status'),
  });

  const openCreate = () => {
    setEditingUniv(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (u: UniversityRecord) => {
    setEditingUniv(u);
    setForm({
      code: u.code,
      fullName: u.fullName,
      shortName: u.shortName,
      state: u.state,
      city: u.city,
      officialEmail: u.officialEmail,
      contactNumber: u.contactNumber,
      teamManagerName: u.teamManagerName,
      teamManagerContact: u.teamManagerContact,
      expectedParticipants: u.expectedParticipants,
      registrationStatus: u.registrationStatus,
      remarks: u.remarks ?? '',
    });
    setFormOpen(true);
  };

  const handleExportCsv = () => {
    const headers = [
      'Code',
      'Full Name',
      'Short Name',
      'State',
      'City',
      'Official Email',
      'Contact',
      'Team Manager',
      'Manager Contact',
      'Expected',
      'Registered',
      'Status',
      'Active',
    ];
    const lines = [
      headers.map(sanitizeCsvCell).join(','),
      ...universities.map((u) =>
        [
          u.code,
          u.fullName,
          u.shortName,
          u.state,
          u.city,
          u.officialEmail,
          u.contactNumber,
          u.teamManagerName,
          u.teamManagerContact,
          u.expectedParticipants,
          u.registeredCount ?? 0,
          u.registrationStatus,
          u.isActive ? 'ACTIVE' : 'INACTIVE',
        ]
          .map(sanitizeCsvCell)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aiu_pms_universities_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900 dark:text-white">
            Universities Management
          </h1>
          <p className="text-xs text-slate-500">
            Manage participating universities, team managers, and supervisor assignments
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={handleExportCsv}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button variant="accent" size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" /> Add University
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search by university name, short name, code, or city..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={stateFilter} onChange={(e) => setStateFilter(e.target.value)}>
            <option value="">All States</option>
            {statesList.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      {/* Table */}
      <Card>
        {isLoading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : universities.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            <Building2 className="mx-auto mb-2 h-8 w-8 text-slate-400" />
            No universities match the current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">University</th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">Team Manager</th>
                  <th className="px-4 py-3">Registered / Expected</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {universities.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono text-xs font-semibold">{u.code}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{u.fullName}</p>
                      <p className="text-xs text-slate-500">{u.officialEmail}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                      {u.city}, {u.state}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-medium">{u.teamManagerName}</p>
                      <p className="text-slate-500">{u.teamManagerContact}</p>
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold">
                      {u.registeredCount ?? 0} / {u.expectedParticipants}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        <StatusBadge status={u.registrationStatus} />
                        <StatusBadge status={u.isActive ? 'ACTIVE' : 'INACTIVE'} />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <Button variant="ghost" size="sm" onClick={() => setViewUniv(u)} title="View participants & supervisors">
                          <Users className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => openEdit(u)} title="Edit">
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            if (
                              !u.isActive ||
                              window.confirm(`Deactivate university ${u.fullName}?`)
                            ) {
                              toggleActiveMutation.mutate(u);
                            }
                          }}
                        >
                          {u.isActive ? 'Deactivate' : 'Activate'}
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

      {/* Add / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingUniv ? `Edit ${editingUniv.shortName}` : 'Add Participating University'}
        maxWidth="max-w-2xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate(form);
          }}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          <div>
            <Label required>University Code</Label>
            <Input
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              placeholder="e.g. TEZU"
              required
            />
          </div>
          <div>
            <Label required>Short Name</Label>
            <Input
              value={form.shortName}
              onChange={(e) => setForm({ ...form, shortName: e.target.value })}
              placeholder="e.g. Tezpur Univ"
              required
            />
          </div>
          <div className="sm:col-span-2">
            <Label required>Full University Name</Label>
            <Input
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              placeholder="Tezpur University"
              required
            />
          </div>
          <div>
            <Label required>State</Label>
            <Input
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
              required
            />
          </div>
          <div>
            <Label required>City</Label>
            <Input
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              required
            />
          </div>
          <div>
            <Label required>Official Email</Label>
            <Input
              type="email"
              value={form.officialEmail}
              onChange={(e) => setForm({ ...form, officialEmail: e.target.value })}
              required
            />
          </div>
          <div>
            <Label required>Official Contact Number</Label>
            <Input
              value={form.contactNumber}
              onChange={(e) => setForm({ ...form, contactNumber: e.target.value })}
              placeholder="+91-9876543210"
              required
            />
          </div>
          <div>
            <Label required>Team Manager Name</Label>
            <Input
              value={form.teamManagerName}
              onChange={(e) => setForm({ ...form, teamManagerName: e.target.value })}
              required
            />
          </div>
          <div>
            <Label required>Team Manager Contact</Label>
            <Input
              value={form.teamManagerContact}
              onChange={(e) => setForm({ ...form, teamManagerContact: e.target.value })}
              placeholder="+91-9876543211"
              required
            />
          </div>
          <div>
            <Label>Expected Participants</Label>
            <Input
              type="number"
              min={0}
              value={form.expectedParticipants}
              onChange={(e) => setForm({ ...form, expectedParticipants: Number(e.target.value) })}
            />
          </div>
          <div>
            <Label>Registration Status</Label>
            <Select
              value={form.registrationStatus}
              onChange={(e) =>
                setForm({
                  ...form,
                  registrationStatus: e.target.value as UnivFormState['registrationStatus'],
                })
              }
            >
              {Object.values(UNIVERSITY_REGISTRATION_STATUSES).map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Label>Remarks</Label>
            <Textarea
              value={form.remarks}
              onChange={(e) => setForm({ ...form, remarks: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button variant="outline" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save University'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* University Detail (Participants & Supervisors) Modal */}
      <Modal
        open={Boolean(viewUniv)}
        onClose={() => setViewUniv(null)}
        title={viewUniv?.fullName ?? ''}
        subtitle={`${viewUniv?.city}, ${viewUniv?.state} • Code: ${viewUniv?.code}`}
        maxWidth="max-w-3xl"
      >
        <div className="space-y-5">
          <div>
            <h4 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
              <ShieldCheck className="h-4 w-4 text-[#F97316]" /> Assigned Supervisors ({univSupervisors.length})
            </h4>
            {univSupervisors.length === 0 ? (
              <p className="text-xs text-slate-500">No supervisors assigned yet.</p>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {univSupervisors.map((s) => (
                  <div key={s.id} className="rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-800">
                    <p className="font-semibold">{s.fullName}</p>
                    <p className="text-slate-500">{s.email} • {s.contactNumber}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <h4 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
              <Users className="h-4 w-4 text-[#0F172A] dark:text-slate-200" /> Registered Participants (
              {univParticipants?.total ?? 0})
            </h4>
            {!univParticipants || univParticipants.items.length === 0 ? (
              <p className="text-xs text-slate-500">No participants registered for this university yet.</p>
            ) : (
              <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800">
                    <tr>
                      <th className="px-3 py-2">ID</th>
                      <th className="px-3 py-2">Name</th>
                      <th className="px-3 py-2">Role</th>
                      <th className="px-3 py-2">Categories</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {univParticipants.items.map((p) => (
                      <tr key={p.id}>
                        <td className="px-3 py-2 font-mono">{p.participantCode}</td>
                        <td className="px-3 py-2 font-medium">{p.fullName}</td>
                        <td className="px-3 py-2">{p.participantType}</td>
                        <td className="px-3 py-2">{p.categories.join(', ') || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
