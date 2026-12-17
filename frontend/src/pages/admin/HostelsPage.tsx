import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit2, Hotel, Plus, Trash2, Upload, Users } from 'lucide-react';
import { toast } from 'sonner';
import { HOSTEL_TYPES, type AccommodationAllocationView, type HostelRecord, type HostelType } from '@aiu-pms/shared';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button, Card, Input, Label, Modal, Select, Skeleton, Textarea } from '@/components/ui/primitives';
import { apiRequest } from '@/services/apiClient';

export function HostelsPage(): JSX.Element {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<HostelRecord | null>(null);
  const [viewHostel, setViewHostel] = useState<HostelRecord | null>(null);
  const [form, setForm] = useState({
    name: '',
    hostelType: 'MALE' as HostelType,
    supervisorName: '',
    supervisorContact: '',
    remarks: '',
  });

  const { data: hostels = [], isLoading } = useQuery({
    queryKey: ['hostels', 'all'],
    queryFn: () => apiRequest<HostelRecord[]>('/hostels?includeInactive=true'),
  });

  const { data: hostelAllocations = [] } = useQuery({
    queryKey: ['hostel-allocations', viewHostel?.id],
    enabled: Boolean(viewHostel),
    queryFn: () =>
      apiRequest<
        Array<
          AccommodationAllocationView & {
            participantName: string;
            participantCode: string;
            universityName: string;
          }
        >
      >(`/allocations?hostelId=${viewHostel!.id}&status=ALLOCATED`),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      editing
        ? apiRequest(`/hostels/${editing.id}`, { method: 'PATCH', body: JSON.stringify(form) })
        : apiRequest('/hostels', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['hostels'] });
      toast.success(editing ? 'Hostel updated' : 'Hostel created');
      setOpen(false);
      setEditing(null);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Save failed'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/hostels/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['hostels'] });
      toast.success('Hostel deleted');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Delete failed'),
  });

  const importMutation = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append('file', file);
      return apiRequest<{ importedCount: number }>('/hostels/import', { method: 'POST', body: fd });
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['hostels'] });
      toast.success(`Imported ${res.importedCount} hostel(s)`);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Import failed'),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900 dark:text-white">
            Hostel Master Management
          </h1>
          <p className="text-xs text-slate-500">
            Dynamically add, edit, import, or deactivate championship hostels
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900">
            <Upload className="h-3.5 w-3.5" /> Import Excel/CSV
            <input
              type="file"
              accept=".xlsx,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) importMutation.mutate(f);
                e.target.value = '';
              }}
            />
          </label>
          <Button
            variant="accent"
            size="sm"
            onClick={() => {
              setEditing(null);
              setForm({
                name: '',
                hostelType: 'MALE',
                supervisorName: '',
                supervisorContact: '',
                remarks: '',
              });
              setOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Add Hostel
          </Button>
        </div>
      </div>

      <Card>
        {isLoading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : hostels.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            <Hotel className="mx-auto mb-2 h-8 w-8 text-slate-400" />
            No hostels configured yet. Add one above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3">Hostel Name</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Rooms</th>
                  <th className="px-4 py-3">Occupied / Capacity</th>
                  <th className="px-4 py-3">Hostel Supervisor</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {hostels.map((h) => (
                  <tr key={h.id}>
                    <td className="px-4 py-3 font-medium">{h.name}</td>
                    <td className="px-4 py-3 text-xs">{h.hostelType}</td>
                    <td className="px-4 py-3 text-xs">{h.totalRooms}</td>
                    <td className="px-4 py-3 text-xs font-semibold">
                      {h.totalCapacity === 0 && (h.remarks ?? '').toLowerCase().includes('unknown')
                        ? 'Unknown'
                        : `${h.occupiedBeds ?? 0} / ${h.totalCapacity} (${h.availableBeds ?? 0} free)`}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p>{h.supervisorName}</p>
                      <p className="text-slate-500">{h.supervisorContact}</p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={h.isActive ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setViewHostel(h)}
                          title="View Hostel Participants"
                        >
                          <Users className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditing(h);
                            setForm({
                              name: h.name,
                              hostelType: h.hostelType,
                              supervisorName: h.supervisorName,
                              supervisorContact: h.supervisorContact,
                              remarks: h.remarks ?? '',
                            });
                            setOpen(true);
                          }}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            if (window.confirm(`Delete hostel ${h.name}?`)) {
                              deleteMutation.mutate(h.id);
                            }
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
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

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Add Hostel'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label required>Hostel Name</Label>
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </div>
          <div>
            <Label required>Hostel Type / Eligibility</Label>
            <Select
              value={form.hostelType}
              onChange={(e) => setForm({ ...form, hostelType: e.target.value as HostelType })}
            >
              {Object.values(HOSTEL_TYPES).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label required>Hostel Supervisor / Warden Name</Label>
            <Input
              value={form.supervisorName}
              onChange={(e) => setForm({ ...form, supervisorName: e.target.value })}
              required
            />
          </div>
          <div>
            <Label required>Supervisor Contact</Label>
            <Input
              value={form.supervisorContact}
              onChange={(e) => setForm({ ...form, supervisorContact: e.target.value })}
              required
            />
          </div>
          <div>
            <Label>Remarks</Label>
            <Textarea
              value={form.remarks}
              onChange={(e) => setForm({ ...form, remarks: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              Save Hostel
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(viewHostel)}
        onClose={() => setViewHostel(null)}
        title={`Participants in ${viewHostel?.name ?? ''}`}
        subtitle={`${hostelAllocations.length} active participant allocation(s)`}
        maxWidth="max-w-2xl"
      >
        {hostelAllocations.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-500">
            No active participant allocations in this hostel.
          </p>
        ) : (
          <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800">
                <tr>
                  <th className="px-3 py-2">Participant ID</th>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">University</th>
                  <th className="px-3 py-2">Room / Bed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {hostelAllocations.map((a) => (
                  <tr key={a.id}>
                    <td className="px-3 py-2 font-mono">{a.participantCode}</td>
                    <td className="px-3 py-2 font-medium">{a.participantName}</td>
                    <td className="px-3 py-2">{a.universityName}</td>
                    <td className="px-3 py-2">
                      Rm {a.roomNumber} {a.bedNumber ? `• ${a.bedNumber}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  );
}
