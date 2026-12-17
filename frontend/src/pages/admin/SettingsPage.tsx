import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ALLOCATION_AUTHORITIES, type AllocationAuthority, type AppSettingsMap } from '@aiu-pms/shared';
import { Button, Card, CardHeader, Input, Label, Select } from '@/components/ui/primitives';
import { apiRequest } from '@/services/apiClient';

export function SettingsPage(): JSX.Element {
  const qc = useQueryClient();
  const { data: settings } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiRequest<AppSettingsMap>('/settings'),
  });

  const [draft, setDraft] = useState<Partial<AppSettingsMap>>({});
  const form: Partial<AppSettingsMap> = { ...(settings ?? {}), ...draft };

  const saveMutation = useMutation({
    mutationFn: () =>
      apiRequest<AppSettingsMap>('/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          allocationAuthority: form.allocationAuthority,
          releaseBedOnCheckout: form.releaseBedOnCheckout,
          allowSupervisorExport: form.allowSupervisorExport,
          allowOfflineAllocationPending: form.allowOfflineAllocationPending,
          championshipName: form.championshipName,
          hostInstitution: form.hostInstitution,
          dataRetentionDays: form.dataRetentionDays,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['settings'] });
      setDraft({});
      toast.success('Application settings saved');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to save settings'),
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-slate-900 dark:text-white">
          System Settings & Operational Authority
        </h1>
        <p className="text-xs text-slate-500">
          Configure bed release rules, export policies, retention, and allocation authority
        </p>
      </div>

      <Card>
        <CardHeader title="Championship & Synchronization Policy" />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-4 p-5"
        >
          <div>
            <Label>Championship Title</Label>
            <Input
              value={form.championshipName ?? ''}
              onChange={(e) => setDraft({ ...draft, championshipName: e.target.value })}
            />
          </div>
          <div>
            <Label>Host Institution</Label>
            <Input
              value={form.hostInstitution ?? ''}
              onChange={(e) => setDraft({ ...draft, hostInstitution: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Operational Authority (Hostel Beds & Inventory)</Label>
              <Select
                value={form.allocationAuthority ?? ALLOCATION_AUTHORITIES.LOCAL_CAMPUS}
                onChange={(e) =>
                  setDraft({ ...draft, allocationAuthority: e.target.value as AllocationAuthority })
                }
              >
                <option value="LOCAL_CAMPUS">LOCAL CAMPUS SERVER (Recommended)</option>
                <option value="CLOUD">CLOUD FIRESTORE</option>
              </Select>
            </div>
            <div>
              <Label>Data Retention (Days)</Label>
              <Input
                type="number"
                min={30}
                max={3650}
                value={form.dataRetentionDays ?? 365}
                onChange={(e) => setDraft({ ...draft, dataRetentionDays: Number(e.target.value) })}
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-2 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(form.releaseBedOnCheckout)}
                onChange={(e) => setDraft({ ...draft, releaseBedOnCheckout: e.target.checked })}
              />
              <span>Automatically release bed allocation upon participant check-out</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(form.allowSupervisorExport)}
                onChange={(e) => setDraft({ ...draft, allowSupervisorExport: e.target.checked })}
              />
              <span>Allow supervisors to export their own university&apos;s participant reports</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(form.allowOfflineAllocationPending)}
                onChange={(e) =>
                  setDraft({ ...draft, allowOfflineAllocationPending: e.target.checked })
                }
              />
              <span>Save cloud allocation requests as pending when campus authority is unreachable</span>
            </label>
          </div>

          <div className="flex justify-end pt-3">
            <Button type="submit" variant="accent" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save Settings'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
