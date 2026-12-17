import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, LogOut, Search } from 'lucide-react';
import { toast } from 'sonner';
import {
  ROLES,
  formatIstDateTime,
  type PaginatedResponse,
  type ParticipantRecord,
} from '@aiu-pms/shared';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button, Card, CardHeader, Input, Label, Select, Textarea } from '@/components/ui/primitives';
import { apiRequest } from '@/services/apiClient';
import { useAuthStore } from '@/stores/authStore';

export function CheckOutPage(): JSX.Element {
  const user = useAuthStore((s) => s.user);
  const isAdmin = user?.role === ROLES.ADMIN;
  const qc = useQueryClient();

  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<ParticipantRecord | null>(null);
  const [remarks, setRemarks] = useState('');
  const [overridePending, setOverridePending] = useState(false);
  const [exceptionReason, setExceptionReason] = useState('');
  const [returnMap, setReturnMap] = useState<
    Record<string, { quantity: number; condition: 'GOOD' | 'FAIR' | 'DAMAGED' | 'MISSING' }>
  >({});

  const { data } = useQuery({
    queryKey: ['participants', 'checkout-search', search],
    queryFn: () =>
      apiRequest<PaginatedResponse<ParticipantRecord>>(
        `/participants?pageSize=25&search=${encodeURIComponent(search)}`
      ),
  });

  const selectParticipant = (p: ParticipantRecord) => {
    setSelected(p);
    setOverridePending(false);
    setExceptionReason('');
    const init: typeof returnMap = {};
    for (const item of p.materialSummary?.items ?? []) {
      if (item.outstanding > 0) {
        init[item.materialId] = { quantity: item.outstanding, condition: 'GOOD' };
      }
    }
    setReturnMap(init);
  };

  const checkOutMutation = useMutation({
    mutationFn: () => {
      if (!selected) throw new Error('Select a participant');
      const materialReturns = Object.entries(returnMap)
        .filter(([, val]) => val.quantity > 0)
        .map(([materialId, val]) => ({
          materialId,
          quantity: val.quantity,
          condition: val.condition,
        }));

      return apiRequest('/check-out', {
        method: 'POST',
        body: JSON.stringify({
          participantId: selected.id,
          eventTimestamp: new Date().toISOString(),
          remarks: remarks.trim() || null,
          overridePendingMaterials: overridePending,
          exceptionReason: overridePending ? exceptionReason.trim() : null,
          materialReturns,
        }),
      });
    },
    onSuccess: () => {
      toast.success(`Checked out ${selected?.fullName}`);
      setSelected(null);
      setRemarks('');
      qc.invalidateQueries({ queryKey: ['participants'] });
      qc.invalidateQueries({ queryKey: ['hostels'] });
      qc.invalidateQueries({ queryKey: ['materials'] });
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
      qc.invalidateQueries({ queryKey: ['supervisor-dashboard'] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Check-out failed'),
  });

  const outstandingItems = (selected?.materialSummary?.items ?? []).filter((i) => i.outstanding > 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-slate-900 dark:text-white">
          Participant Check-Out & Clearance Desk
        </h1>
        <p className="text-xs text-slate-500">
          Verify material returns, record check-out timestamp (IST), and release hostel bed allocation
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="1. Select Checked-In Participant" />
          <div className="space-y-3 p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Search ID, name, university, phone..."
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
                  onClick={() => selectParticipant(p)}
                  className={`flex w-full items-center justify-between p-3 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                    selected?.id === p.id ? 'bg-orange-50 dark:bg-orange-950/30' : ''
                  }`}
                >
                  <div>
                    <p className="font-semibold">
                      {p.fullName}{' '}
                      <span className="font-mono text-[#F97316]">({p.participantCode})</span>
                    </p>
                    <p className="text-slate-500">
                      {p.universityShortName ?? p.universityName} • Pending Materials:{' '}
                      {p.materialSummary?.totalPending ?? 0}
                    </p>
                  </div>
                  <StatusBadge status={p.stay?.status ?? 'NOT_CHECKED_IN'} />
                </button>
              ))}
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="2. Clearance & Check-Out" />
          {!selected ? (
            <div className="p-8 text-center text-sm text-slate-400">
              Select a participant to process material clearance and check-out.
            </div>
          ) : (
            <div className="space-y-4 p-5 text-xs">
              <div className="rounded-lg bg-slate-50 p-4 dark:bg-slate-800/60">
                <p className="text-sm font-bold">{selected.fullName}</p>
                <p className="text-slate-500">
                  {selected.participantCode} • Checked in:{' '}
                  {formatIstDateTime(selected.stay?.checkInAt)}
                </p>
                <p className="mt-1">
                  Accommodation:{' '}
                  <strong>
                    {selected.allocation
                      ? `${selected.allocation.hostelName}, Rm ${selected.allocation.roomNumber} (${
                          selected.allocation.bedNumber ?? 'No Bed'
                        })`
                      : 'None'}
                  </strong>
                </p>
              </div>

              {outstandingItems.length > 0 && (
                <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/30">
                  <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="h-4 w-4" />
                    <span>Outstanding Materials ({outstandingItems.length} item types)</span>
                  </div>
                  {outstandingItems.map((item) => {
                    const entry = returnMap[item.materialId] ?? {
                      quantity: 0,
                      condition: 'GOOD' as const,
                    };
                    return (
                      <div
                        key={item.materialId}
                        className="grid grid-cols-3 items-center gap-2 rounded bg-white p-2 dark:bg-slate-900"
                      >
                        <div>
                          <p className="font-medium">{item.materialName}</p>
                          <p className="text-[10px] text-slate-500">
                            Outstanding: {item.outstanding}
                          </p>
                        </div>
                        <Input
                          type="number"
                          min={0}
                          max={item.outstanding}
                          value={entry.quantity}
                          onChange={(e) =>
                            setReturnMap((prev) => ({
                              ...prev,
                              [item.materialId]: { ...entry, quantity: Number(e.target.value) },
                            }))
                          }
                          className="h-8 text-xs"
                        />
                        <Select
                          value={entry.condition}
                          onChange={(e) =>
                            setReturnMap((prev) => ({
                              ...prev,
                              [item.materialId]: {
                                ...entry,
                                condition: e.target.value as 'GOOD' | 'FAIR' | 'DAMAGED' | 'MISSING',
                              },
                            }))
                          }
                          className="h-8 text-xs"
                        >
                          <option value="GOOD">GOOD</option>
                          <option value="FAIR">FAIR</option>
                          <option value="DAMAGED">DAMAGED</option>
                          <option value="MISSING">MISSING</option>
                        </Select>
                      </div>
                    );
                  })}

                  {isAdmin && (
                    <div className="space-y-2 border-t border-amber-200 pt-2 dark:border-amber-800">
                      <label className="flex cursor-pointer items-center gap-2 font-medium text-amber-900 dark:text-amber-200">
                        <input
                          type="checkbox"
                          checked={overridePending}
                          onChange={(e) => setOverridePending(e.target.checked)}
                        />
                        <span>Admin Exception: Approve checkout with unreturned materials</span>
                      </label>
                      {overridePending && (
                        <Input
                          placeholder="Mandatory exception approval reason..."
                          value={exceptionReason}
                          onChange={(e) => setExceptionReason(e.target.value)}
                        />
                      )}
                    </div>
                  )}
                </div>
              )}

              <div>
                <Label>Check-Out Remarks</Label>
                <Textarea
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Optional departure notes..."
                />
              </div>

              <Button
                variant="danger"
                className="w-full"
                disabled={
                  checkOutMutation.isPending || selected.stay?.status !== 'CHECKED_IN'
                }
                onClick={() => checkOutMutation.mutate()}
              >
                <LogOut className="h-4 w-4" />
                {selected.stay?.status !== 'CHECKED_IN'
                  ? 'Must Be Checked In First'
                  : 'Confirm Check-Out & Release Bed'}
              </Button>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
