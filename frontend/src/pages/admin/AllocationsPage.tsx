import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import type {
  AccommodationAllocationView,
  BedRecord,
  HostelRecord,
  PaginatedResponse,
  ParticipantRecord,
  RoomRecord,
} from '@aiu-pms/shared';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button, Card, Input, Label, Modal, Select } from '@/components/ui/primitives';
import { apiRequest } from '@/services/apiClient';

type AllocationListItem = AccommodationAllocationView & {
  participantName: string;
  participantCode: string;
  universityName: string;
};

export function AllocationsPage(): JSX.Element {
  const qc = useQueryClient();
  const [hostelFilter, setHostelFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALLOCATED');
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    participantId: '',
    hostelId: '',
    roomId: '',
    bedId: '',
    remarks: '',
  });

  const { data: allocations = [] } = useQuery({
    queryKey: ['allocations', hostelFilter, statusFilter],
    queryFn: () => {
      const p = new URLSearchParams();
      if (hostelFilter) p.set('hostelId', hostelFilter);
      if (statusFilter) p.set('status', statusFilter);
      return apiRequest<AllocationListItem[]>(`/allocations?${p.toString()}`);
    },
  });

  const { data: hostels = [] } = useQuery({
    queryKey: ['hostels'],
    queryFn: () => apiRequest<HostelRecord[]>('/hostels'),
  });

  const { data: participantsData } = useQuery({
    queryKey: ['participants', 'for-alloc'],
    queryFn: () => apiRequest<PaginatedResponse<ParticipantRecord>>('/participants?pageSize=200'),
  });

  const { data: availRooms = [] } = useQuery({
    queryKey: ['rooms', form.hostelId, 'available'],
    enabled: Boolean(form.hostelId),
    queryFn: () => apiRequest<RoomRecord[]>(`/rooms?hostelId=${form.hostelId}&onlyAvailable=true`),
  });

  const { data: availBeds = [] } = useQuery({
    queryKey: ['beds', form.roomId, 'available'],
    enabled: Boolean(form.roomId),
    queryFn: () => apiRequest<BedRecord[]>(`/beds?roomId=${form.roomId}&onlyAvailable=true`),
  });

  const allocateMutation = useMutation({
    mutationFn: () =>
      apiRequest('/allocations', {
        method: 'POST',
        body: JSON.stringify({
          participantId: form.participantId,
          hostelId: form.hostelId,
          roomId: form.roomId,
          bedId: form.bedId || null,
          remarks: form.remarks || null,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['allocations'] });
      qc.invalidateQueries({ queryKey: ['participants'] });
      qc.invalidateQueries({ queryKey: ['hostels'] });
      toast.success('Accommodation allocated');
      setModalOpen(false);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Allocation failed'),
  });

  const releaseMutation = useMutation({
    mutationFn: (participantId: string) =>
      apiRequest(`/allocations/${participantId}/release`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Released by administrator' }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['allocations'] });
      qc.invalidateQueries({ queryKey: ['participants'] });
      qc.invalidateQueries({ queryKey: ['hostels'] });
      toast.success('Allocation released');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Release failed'),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900 dark:text-white">
            Accommodation Allocations
          </h1>
          <p className="text-xs text-slate-500">
            Allocate rooms & beds, reassign participants, and release beds
          </p>
        </div>
        <Button variant="accent" size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" /> New Allocation
        </Button>
      </div>

      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select value={hostelFilter} onChange={(e) => setHostelFilter(e.target.value)}>
            <option value="">All Hostels</option>
            {hostels.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            <option value="ALLOCATED">ALLOCATED</option>
            <option value="PENDING_CONFIRMATION">PENDING CONFIRMATION</option>
            <option value="RELEASED">RELEASED</option>
          </Select>
        </div>
      </Card>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3">Participant</th>
                <th className="px-4 py-3">University</th>
                <th className="px-4 py-3">Hostel</th>
                <th className="px-4 py-3">Room / Bed</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {allocations.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium">{a.participantName}</p>
                    <p className="font-mono text-[11px] text-slate-500">{a.participantCode}</p>
                  </td>
                  <td className="px-4 py-3">{a.universityName}</td>
                  <td className="px-4 py-3 font-medium">{a.hostelName}</td>
                  <td className="px-4 py-3">
                    Rm {a.roomNumber} {a.bedNumber ? `• ${a.bedNumber}` : ''}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={a.allocationStatus} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    {(a.allocationStatus === 'ALLOCATED' ||
                      a.allocationStatus === 'PENDING_CONFIRMATION') && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => releaseMutation.mutate(a.participantId)}
                      >
                        Release Bed
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Allocate Accommodation">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            allocateMutation.mutate();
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
                  {p.participantCode} — {p.fullName} ({p.universityShortName ?? p.universityName})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label required>Hostel</Label>
            <Select
              value={form.hostelId}
              onChange={(e) => setForm({ ...form, hostelId: e.target.value, roomId: '', bedId: '' })}
              required
            >
              <option value="">Select hostel...</option>
              {hostels.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} ({h.availableBeds ?? 0} free)
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label required>Available Room</Label>
            <Select
              value={form.roomId}
              disabled={!form.hostelId}
              onChange={(e) => setForm({ ...form, roomId: e.target.value, bedId: '' })}
              required
            >
              <option value="">Select room...</option>
              {availRooms.map((r) => (
                <option key={r.id} value={r.id}>
                  Room {r.roomNumber} ({r.maxCapacity - r.occupiedCapacity} free)
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Available Bed</Label>
            <Select
              value={form.bedId}
              disabled={!form.roomId}
              onChange={(e) => setForm({ ...form, bedId: e.target.value })}
            >
              <option value="">Auto-assign first available bed</option>
              {availBeds
                .filter((b) => b.bedNumber === 'A' || b.bedNumber === 'B')
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    Bed {b.bedNumber}
                  </option>
                ))}
            </Select>
          </div>
          <div>
            <Label>Remarks</Label>
            <Input
              value={form.remarks}
              onChange={(e) => setForm({ ...form, remarks: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="accent" disabled={allocateMutation.isPending}>
              Allocate
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
