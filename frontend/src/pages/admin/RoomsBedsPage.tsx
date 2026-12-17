import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BedDouble, Edit2, Grid, Layers, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  ROOM_AVAILABILITY_STATUSES,
  type BedRecord,
  type HostelRecord,
  type RoomAvailabilityStatus,
  type RoomRecord,
} from '@aiu-pms/shared';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button, Card, CardHeader, Input, Label, Modal, Select } from '@/components/ui/primitives';
import { apiRequest } from '@/services/apiClient';

export function RoomsBedsPage(): JSX.Element {
  const qc = useQueryClient();
  const [selectedHostelId, setSelectedHostelId] = useState('');
  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [roomSearch, setRoomSearch] = useState('');
  const [singleOpen, setSingleOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [editRoomTarget, setEditRoomTarget] = useState<RoomRecord | null>(null);
  const [editRoomForm, setEditRoomForm] = useState({
    roomNumber: '',
    floor: '',
    maxCapacity: 2,
    availabilityStatus: 'AVAILABLE' as RoomAvailabilityStatus,
    remarks: '',
  });

  const [singleForm, setSingleForm] = useState({
    hostelId: '',
    roomNumber: '101',
    floor: '',
    maxCapacity: 2,
    autoGenerateBeds: true,
  });

  const [bulkForm, setBulkForm] = useState({
    hostelId: '',
    prefix: '',
    startNumber: 101,
    count: 10,
    floor: '1st Floor',
    maxCapacity: 2,
    autoGenerateBeds: true,
  });

  const { data: hostels = [] } = useQuery({
    queryKey: ['hostels'],
    queryFn: () => apiRequest<HostelRecord[]>('/hostels'),
  });

  const activeHostelId = selectedHostelId || hostels[0]?.id || '';

  const { data: rooms = [] } = useQuery({
    queryKey: ['rooms', activeHostelId],
    enabled: Boolean(activeHostelId),
    queryFn: () => apiRequest<RoomRecord[]>(`/rooms?hostelId=${activeHostelId}`),
  });

  const activeRoomId = selectedRoomId || rooms[0]?.id || '';
  const filteredRooms = roomSearch.trim()
    ? rooms.filter((r) => r.roomNumber.toLowerCase().includes(roomSearch.trim().toLowerCase()))
    : rooms;

  const { data: beds = [] } = useQuery({
    queryKey: ['beds', activeRoomId],
    enabled: Boolean(activeRoomId),
    queryFn: () => apiRequest<BedRecord[]>(`/beds?roomId=${activeRoomId}`),
  });
  const abBeds = beds.filter((b) => b.bedNumber === 'A' || b.bedNumber === 'B');

  const createRoomMutation = useMutation({
    mutationFn: () => apiRequest('/rooms', { method: 'POST', body: JSON.stringify(singleForm) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['rooms'] });
      qc.invalidateQueries({ queryKey: ['hostels'] });
      toast.success('Room & beds created');
      setSingleOpen(false);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Creation failed'),
  });

  const bulkRoomsMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ createdCount: number }>('/rooms/bulk', {
        method: 'POST',
        body: JSON.stringify(bulkForm),
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['rooms'] });
      qc.invalidateQueries({ queryKey: ['hostels'] });
      toast.success(`Generated ${res.createdCount} room(s) with beds`);
      setBulkOpen(false);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Bulk creation failed'),
  });

  const bedStatusMutation = useMutation({
    mutationFn: ({ id, occupancyStatus }: { id: string; occupancyStatus: string }) =>
      apiRequest(`/beds/${id}`, { method: 'PATCH', body: JSON.stringify({ occupancyStatus }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['beds'] });
      toast.success('Bed status updated');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Update failed'),
  });

  const editRoomMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/rooms/${editRoomTarget!.id}`, {
        method: 'PATCH',
        body: JSON.stringify(editRoomForm),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['rooms'] });
      qc.invalidateQueries({ queryKey: ['beds'] });
      qc.invalidateQueries({ queryKey: ['hostels'] });
      toast.success('Room updated');
      setEditRoomTarget(null);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Room update failed'),
  });

  const deleteRoomMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/rooms/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['rooms'] });
      qc.invalidateQueries({ queryKey: ['hostels'] });
      setSelectedRoomId('');
      toast.success('Room deleted');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Delete failed'),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900 dark:text-white">
            Rooms & Bed Occupancy Grid
          </h1>
          <p className="text-xs text-slate-500">
            Configure room capacities, bulk-generate rooms, and manage bed availability
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setBulkForm((f) => ({ ...f, hostelId: activeHostelId }));
              setBulkOpen(true);
            }}
          >
            <Layers className="h-4 w-4" /> Bulk Generate Rooms
          </Button>
          <Button
            variant="accent"
            size="sm"
            onClick={() => {
              setSingleForm((f) => ({ ...f, hostelId: activeHostelId }));
              setSingleOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Add Room
          </Button>
        </div>
      </div>

      <Card className="p-4">
        <div className="max-w-sm">
          <Label>Select Hostel</Label>
          <Select
            value={activeHostelId}
            onChange={(e) => {
              setSelectedHostelId(e.target.value);
              setSelectedRoomId('');
            }}
          >
            {hostels.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} ({h.occupiedBeds ?? 0}/{h.totalCapacity} occupied)
              </option>
            ))}
          </Select>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Rooms List */}
        <Card className="lg:col-span-2">
          <CardHeader
            title={`Rooms (${filteredRooms.length})`}
            description="Room numbers start from 101. Click any room to inspect Bed A & Bed B."
            action={
              <Input
                placeholder="Filter room no..."
                value={roomSearch}
                onChange={(e) => setRoomSearch(e.target.value)}
                className="h-8 w-40 text-xs"
              />
            }
          />
          <div className="grid max-h-[460px] grid-cols-2 gap-3 overflow-y-auto p-4 sm:grid-cols-3 md:grid-cols-4">
            {filteredRooms.length === 0 ? (
              <p className="col-span-full py-6 text-center text-xs text-slate-400">
                No rooms match in this hostel yet.
              </p>
            ) : (
              filteredRooms.map((r) => {
                const selected = r.id === activeRoomId;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedRoomId(r.id)}
                    className={`rounded-xl border p-3 text-left transition-all ${
                      selected
                        ? 'border-[#F97316] bg-orange-50/70 ring-1 ring-[#F97316] dark:bg-orange-950/30'
                        : 'border-slate-200 hover:border-slate-300 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-heading text-sm font-bold">Rm {r.roomNumber}</span>
                      <StatusBadge status={r.availabilityStatus} />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{r.floor || 'Ground'}</p>
                    <p className="mt-2 text-xs font-semibold">
                      {r.occupiedCapacity} / {r.maxCapacity} beds
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </Card>

        {/* Beds Grid for Selected Room */}
        <Card>
          <CardHeader
            title="Beds in Room"
            description={
              rooms.find((r) => r.id === activeRoomId)
                ? `Room ${rooms.find((r) => r.id === activeRoomId)!.roomNumber}`
                : 'Select a room'
            }
            action={
              rooms.find((r) => r.id === activeRoomId) ? (
                <div className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const rm = rooms.find((r) => r.id === activeRoomId)!;
                      setEditRoomTarget(rm);
                      setEditRoomForm({
                        roomNumber: rm.roomNumber,
                        floor: rm.floor ?? '',
                        maxCapacity: rm.maxCapacity,
                        availabilityStatus: rm.availabilityStatus,
                        remarks: rm.remarks ?? '',
                      });
                    }}
                    title="Edit Room"
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const rm = rooms.find((r) => r.id === activeRoomId)!;
                      if (window.confirm(`Delete room ${rm.roomNumber}?`)) {
                        deleteRoomMutation.mutate(rm.id);
                      }
                    }}
                    title="Delete Room"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                  </Button>
                </div>
              ) : (
                <Grid className="h-4 w-4 text-slate-400" />
              )
            }
          />
          <div className="space-y-3 p-4">
            {abBeds.length === 0 ? (
              <p className="text-center text-xs text-slate-400">No A/B bed records for this room.</p>
            ) : (
              abBeds.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <BedDouble className="h-4 w-4 text-slate-500" />
                      <span className="text-sm font-semibold">Bed {b.bedNumber}</span>
                      <StatusBadge status={b.occupancyStatus} />
                    </div>
                    {b.occupantName && (
                      <p className="mt-1 text-xs text-slate-500">Occupant: {b.occupantName}</p>
                    )}
                  </div>
                  {b.occupancyStatus !== 'OCCUPIED' && (
                    <Select
                      value={b.occupancyStatus}
                      onChange={(e) =>
                        bedStatusMutation.mutate({ id: b.id, occupancyStatus: e.target.value })
                      }
                      className="h-8 w-32 text-xs"
                    >
                      <option value="AVAILABLE">AVAILABLE</option>
                      <option value="RESERVED">RESERVED</option>
                      <option value="UNAVAILABLE">UNAVAILABLE</option>
                    </Select>
                  )}
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* Add Single Room Modal */}
      <Modal open={singleOpen} onClose={() => setSingleOpen(false)} title="Add Room">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createRoomMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label required>Hostel</Label>
            <Select
              value={singleForm.hostelId}
              onChange={(e) => setSingleForm({ ...singleForm, hostelId: e.target.value })}
              required
            >
              {hostels.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label required>Room Number</Label>
              <Input
                value={singleForm.roomNumber}
                onChange={(e) => setSingleForm({ ...singleForm, roomNumber: e.target.value })}
                required
              />
            </div>
            <div>
              <Label>Floor</Label>
              <Input
                value={singleForm.floor}
                onChange={(e) => setSingleForm({ ...singleForm, floor: e.target.value })}
              />
            </div>
          </div>
          <div>
            <Label required>Beds in Room (Options A &amp; B)</Label>
            <Select
              value={String(singleForm.maxCapacity)}
              onChange={(e) =>
                setSingleForm({ ...singleForm, maxCapacity: Number(e.target.value) })
              }
            >
              <option value="2">2 Beds (Bed A &amp; Bed B)</option>
              <option value="1">1 Bed (Bed A only)</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setSingleOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createRoomMutation.isPending}>
              Create Room & Beds
            </Button>
          </div>
        </form>
      </Modal>

      {/* Bulk Generate Rooms Modal */}
      <Modal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Bulk Generate Rooms & Beds"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            bulkRoomsMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label required>Hostel</Label>
            <Select
              value={bulkForm.hostelId}
              onChange={(e) => setBulkForm({ ...bulkForm, hostelId: e.target.value })}
              required
            >
              {hostels.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label>Prefix</Label>
              <Input
                value={bulkForm.prefix}
                onChange={(e) => setBulkForm({ ...bulkForm, prefix: e.target.value })}
              />
            </div>
            <div>
              <Label required>Start No. (min 101)</Label>
              <Input
                type="number"
                min={101}
                value={bulkForm.startNumber}
                onChange={(e) => setBulkForm({ ...bulkForm, startNumber: Number(e.target.value) })}
              />
            </div>
            <div>
              <Label required>Count</Label>
              <Input
                type="number"
                min={1}
                max={500}
                value={bulkForm.count}
                onChange={(e) => setBulkForm({ ...bulkForm, count: Number(e.target.value) })}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Floor</Label>
              <Input
                value={bulkForm.floor}
                onChange={(e) => setBulkForm({ ...bulkForm, floor: e.target.value })}
              />
            </div>
            <div>
              <Label required>Beds per Room (A &amp; B)</Label>
              <Select
                value={String(bulkForm.maxCapacity)}
                onChange={(e) =>
                  setBulkForm({ ...bulkForm, maxCapacity: Number(e.target.value) })
                }
              >
                <option value="2">2 Beds (Bed A &amp; Bed B)</option>
                <option value="1">1 Bed (Bed A only)</option>
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setBulkOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="accent" disabled={bulkRoomsMutation.isPending}>
              Generate Rooms
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Room Modal */}
      <Modal
        open={Boolean(editRoomTarget)}
        onClose={() => setEditRoomTarget(null)}
        title={`Edit Room ${editRoomTarget?.roomNumber ?? ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            editRoomMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label required>Room Number</Label>
              <Input
                value={editRoomForm.roomNumber}
                onChange={(e) => setEditRoomForm({ ...editRoomForm, roomNumber: e.target.value })}
                required
              />
            </div>
            <div>
              <Label>Floor</Label>
              <Input
                value={editRoomForm.floor}
                onChange={(e) => setEditRoomForm({ ...editRoomForm, floor: e.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label required>Beds in Room (A &amp; B)</Label>
              <Select
                value={String(editRoomForm.maxCapacity)}
                onChange={(e) =>
                  setEditRoomForm({ ...editRoomForm, maxCapacity: Number(e.target.value) })
                }
              >
                <option value="2">2 Beds (Bed A &amp; Bed B)</option>
                <option value="1">1 Bed (Bed A only)</option>
              </Select>
            </div>
            <div>
              <Label>Availability Status</Label>
              <Select
                value={editRoomForm.availabilityStatus}
                onChange={(e) =>
                  setEditRoomForm({
                    ...editRoomForm,
                    availabilityStatus: e.target.value as RoomAvailabilityStatus,
                  })
                }
              >
                {Object.values(ROOM_AVAILABILITY_STATUSES).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div>
            <Label>Remarks</Label>
            <Input
              value={editRoomForm.remarks}
              onChange={(e) => setEditRoomForm({ ...editRoomForm, remarks: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditRoomTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={editRoomMutation.isPending}>
              Save Room
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
