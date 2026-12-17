import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogIn, Search } from 'lucide-react';
import { toast } from 'sonner';
import { formatIstDateTime, type PaginatedResponse, type ParticipantRecord } from '@aiu-pms/shared';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button, Card, CardHeader, Input, Label, Textarea } from '@/components/ui/primitives';
import { apiRequest } from '@/services/apiClient';
import { queueOfflineOperation } from '@/services/offlineDb';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';

export function CheckInPage(): JSX.Element {
  const user = useAuthStore((s) => s.user);
  const isOnline = useUiStore((s) => s.isOnline);
  const qc = useQueryClient();

  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<ParticipantRecord | null>(null);
  const [remarks, setRemarks] = useState('');

  const { data } = useQuery({
    queryKey: ['participants', 'checkin-search', search],
    queryFn: () =>
      apiRequest<PaginatedResponse<ParticipantRecord>>(
        `/participants?pageSize=25&search=${encodeURIComponent(search)}`
      ),
  });

  const checkInMutation = useMutation({
    mutationFn: async () => {
      if (!selected) throw new Error('Select a participant');
      const payload = {
        participantId: selected.id,
        eventTimestamp: new Date().toISOString(),
        remarks: remarks.trim() || null,
      };
      if (!isOnline) {
        await queueOfflineOperation({
          clientOperationId: crypto.randomUUID(),
          operationType: 'CHECK_IN',
          endpoint: '/check-in',
          method: 'POST',
          payload,
          displaySummary: `Check-in ${selected.participantCode}`,
        });
        return null;
      }
      return apiRequest('/check-in', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (res) => {
      if (!res) {
        toast.warning('Offline: Check-in queued in IndexedDB');
      } else {
        toast.success(`Checked in ${selected?.fullName}`);
      }
      setRemarks('');
      setSelected(null);
      qc.invalidateQueries({ queryKey: ['participants'] });
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
      qc.invalidateQueries({ queryKey: ['supervisor-dashboard'] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Check-in failed'),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-slate-900 dark:text-white">
          Participant Check-In Desk
        </h1>
        <p className="text-xs text-slate-500">
          Search participant by ID, name, university, or phone number and record arrival in IST
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="1. Find Participant" />
          <div className="space-y-3 p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Search ID, full name, university, or phone..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {(data?.items ?? []).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelected(p)}
                  className={`flex w-full items-center justify-between p-3 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                    selected?.id === p.id ? 'bg-orange-50 dark:bg-orange-950/30' : ''
                  }`}
                >
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {p.fullName}{' '}
                      <span className="font-mono text-[#F97316]">({p.participantCode})</span>
                    </p>
                    <p className="text-slate-500">
                      {p.universityShortName ?? p.universityName} • {p.contactNumber}
                    </p>
                  </div>
                  <StatusBadge status={p.stay?.status ?? 'NOT_CHECKED_IN'} />
                </button>
              ))}
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="2. Confirm Check-In" />
          {!selected ? (
            <div className="p-8 text-center text-sm text-slate-400">
              Select a participant on the left to record check-in.
            </div>
          ) : (
            <div className="space-y-4 p-5 text-xs">
              <div className="rounded-lg bg-slate-50 p-4 dark:bg-slate-800/60">
                <p className="text-sm font-bold">{selected.fullName}</p>
                <p className="text-slate-500">
                  {selected.participantCode} • {selected.universityName}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-slate-500">Allocated Hostel / Room:</span>
                    <p className="font-semibold">
                      {selected.allocation
                        ? `${selected.allocation.hostelName}, Rm ${selected.allocation.roomNumber} (${
                            selected.allocation.bedNumber ?? 'No Bed'
                          })`
                        : 'Not Allocated'}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Operator Identity:</span>
                    <p className="font-semibold">{user?.fullName}</p>
                  </div>
                  <div>
                    <span className="text-slate-500">Current Stay Status:</span>
                    <div className="mt-1">
                      <StatusBadge status={selected.stay?.status ?? 'NOT_CHECKED_IN'} />
                    </div>
                  </div>
                  {selected.stay?.checkInAt && (
                    <div>
                      <span className="text-slate-500">Check-in Time (IST):</span>
                      <p className="font-semibold">{formatIstDateTime(selected.stay.checkInAt)}</p>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <Label>Arrival Remarks</Label>
                <Textarea
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Optional check-in notes..."
                />
              </div>

              <Button
                variant="success"
                className="w-full"
                disabled={
                  checkInMutation.isPending ||
                  selected.stay?.status === 'CHECKED_IN' ||
                  selected.stay?.status === 'CHECKED_OUT'
                }
                onClick={() => checkInMutation.mutate()}
              >
                <LogIn className="h-4 w-4" />
                {selected.stay?.status === 'CHECKED_IN'
                  ? 'Already Checked In'
                  : selected.stay?.status === 'CHECKED_OUT'
                    ? 'Already Checked Out'
                    : 'Confirm Check-In (IST Server Time)'}
              </Button>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
