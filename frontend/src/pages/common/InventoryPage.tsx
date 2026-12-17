import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Package, Plus } from 'lucide-react';
import { toast } from 'sonner';
import {
  MATERIAL_CONDITIONS,
  MATERIAL_TRANSACTION_TYPES,
  ROLES,
  formatIstDateTime,
  type MaterialCondition,
  type MaterialRecord,
  type MaterialTransactionRecord,
  type MaterialTransactionType,
  type PaginatedResponse,
  type ParticipantRecord,
} from '@aiu-pms/shared';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button, Card, CardHeader, Input, Label, Modal, Select, Textarea } from '@/components/ui/primitives';
import { apiRequest } from '@/services/apiClient';
import { queueOfflineOperation } from '@/services/offlineDb';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';

export function InventoryPage(): JSX.Element {
  const user = useAuthStore((s) => s.user);
  const isOnline = useUiStore((s) => s.isOnline);
  const isAdmin = user?.role === ROLES.ADMIN;
  const qc = useQueryClient();

  const [newMatOpen, setNewMatOpen] = useState(false);
  const [newMat, setNewMat] = useState({ name: '', initialStock: 0 });
  const [stockOpen, setStockOpen] = useState(false);
  const [stockForm, setStockForm] = useState({ materialId: '', quantity: 10, remarks: '' });

  const [txForm, setTxForm] = useState({
    participantId: '',
    materialId: '',
    transactionType: 'ISSUE' as MaterialTransactionType,
    quantity: 1,
    condition: 'GOOD' as MaterialCondition,
    remarks: '',
  });

  const { data: materials = [] } = useQuery({
    queryKey: ['materials'],
    queryFn: () => apiRequest<MaterialRecord[]>('/materials'),
  });

  const { data: participantsData } = useQuery({
    queryKey: ['participants', 'for-materials'],
    queryFn: () => apiRequest<PaginatedResponse<ParticipantRecord>>('/participants?pageSize=200'),
  });

  const { data: recentTxData } = useQuery({
    queryKey: ['material-transactions', 'recent'],
    queryFn: () =>
      apiRequest<PaginatedResponse<MaterialTransactionRecord>>('/material-transactions?pageSize=15'),
  });

  const createMatMutation = useMutation({
    mutationFn: () => apiRequest('/materials', { method: 'POST', body: JSON.stringify(newMat) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['materials'] });
      toast.success('New material type added');
      setNewMatOpen(false);
      setNewMat({ name: '', initialStock: 0 });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to create material'),
  });

  const addStockMutation = useMutation({
    mutationFn: () =>
      apiRequest('/material-transactions', {
        method: 'POST',
        body: JSON.stringify({
          materialId: stockForm.materialId,
          transactionType: MATERIAL_TRANSACTION_TYPES.STOCK_ADDITION,
          quantity: stockForm.quantity,
          condition: MATERIAL_CONDITIONS.NEW,
          remarks: stockForm.remarks || 'Admin stock replenishment',
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['materials'] });
      qc.invalidateQueries({ queryKey: ['material-transactions'] });
      toast.success('Stock added to inventory');
      setStockOpen(false);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Stock addition failed'),
  });

  const txMutation = useMutation({
    mutationFn: async () => {
      const payload = { ...txForm, eventTimestamp: new Date().toISOString() };
      if (!isOnline) {
        await queueOfflineOperation({
          clientOperationId: crypto.randomUUID(),
          operationType: 'MATERIAL_TX',
          endpoint: '/material-transactions',
          method: 'POST',
          payload,
          displaySummary: `${txForm.transactionType} x${txForm.quantity}`,
        });
        return null;
      }
      return apiRequest('/material-transactions', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (res) => {
      if (!res) {
        toast.warning('Offline: Material transaction queued in IndexedDB');
      } else {
        qc.invalidateQueries({ queryKey: ['materials'] });
        qc.invalidateQueries({ queryKey: ['material-transactions'] });
        qc.invalidateQueries({ queryKey: ['participants'] });
        toast.success('Material transaction recorded');
      }
      setTxForm((f) => ({ ...f, quantity: 1, remarks: '' }));
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Transaction failed'),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900 dark:text-white">
            {isAdmin ? 'Material Inventory & Distribution' : 'Material Issue & Return Desk'}
          </h1>
          <p className="text-xs text-slate-500">
            Track stock, issue items to participants, and record returns, damage, or missing items
          </p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setStockOpen(true)}>
              <Plus className="h-4 w-4" /> Add Stock
            </Button>
            <Button variant="accent" size="sm" onClick={() => setNewMatOpen(true)}>
              <Package className="h-4 w-4" /> Add Material Type
            </Button>
          </div>
        )}
      </div>

      {/* Inventory Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {materials.map((m) => (
          <Card key={m.id} className="p-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-base font-semibold">{m.name}</h3>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold dark:bg-slate-800">
                {m.availableStock} avail
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
              <span>Total Stock: {m.totalStock}</span>
              <span>Issued: {m.issuedQuantity}</span>
              <span>Returned: {m.returnedQuantity}</span>
              <span className="text-[#DC2626]">
                Dmg/Miss: {m.damagedQuantity + m.missingQuantity}
              </span>
            </div>
          </Card>
        ))}
      </div>

      {/* Issue / Return Form */}
      <Card>
        <CardHeader
          title="Record Participant Material Transaction"
          description="All transactions are immutable ledger entries; stock and outstanding quantities are validated server-side."
        />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            txMutation.mutate();
          }}
          className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3"
        >
          <div>
            <Label required>Participant</Label>
            <Select
              value={txForm.participantId}
              onChange={(e) => setTxForm({ ...txForm, participantId: e.target.value })}
              required
            >
              <option value="">Select participant...</option>
              {(participantsData?.items ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.participantCode} — {p.fullName} (Out: {p.materialSummary?.totalPending ?? 0})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label required>Material</Label>
            <Select
              value={txForm.materialId}
              onChange={(e) => setTxForm({ ...txForm, materialId: e.target.value })}
              required
            >
              <option value="">Select material...</option>
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.availableStock} in stock)
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label required>Transaction Type</Label>
            <Select
              value={txForm.transactionType}
              onChange={(e) =>
                setTxForm({
                  ...txForm,
                  transactionType: e.target.value as MaterialTransactionType,
                })
              }
            >
              <option value="ISSUE">ISSUE</option>
              <option value="RETURN">RETURN</option>
              <option value="DAMAGE">DAMAGE</option>
              <option value="MISSING">MISSING</option>
              {isAdmin && <option value="ADJUSTMENT">ADJUSTMENT</option>}
            </Select>
          </div>
          <div>
            <Label required>Quantity</Label>
            <Input
              type="number"
              min={1}
              value={txForm.quantity}
              onChange={(e) => setTxForm({ ...txForm, quantity: Number(e.target.value) })}
              required
            />
          </div>
          <div>
            <Label required>Condition</Label>
            <Select
              value={txForm.condition}
              onChange={(e) =>
                setTxForm({ ...txForm, condition: e.target.value as MaterialCondition })
              }
            >
              {Object.values(MATERIAL_CONDITIONS).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Remarks</Label>
            <Input
              value={txForm.remarks}
              onChange={(e) => setTxForm({ ...txForm, remarks: e.target.value })}
            />
          </div>
          <div className="flex justify-end sm:col-span-2 lg:col-span-3">
            <Button type="submit" variant="accent" disabled={txMutation.isPending}>
              Record Transaction
            </Button>
          </div>
        </form>
      </Card>

      {/* Recent Material Transactions */}
      <Card>
        <CardHeader
          title="Recent Material Transactions"
          description={
            isAdmin
              ? 'Latest transactions across all universities'
              : 'Latest transactions for your assigned university'
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
              <tr>
                <th className="px-4 py-2.5">Date & Time (IST)</th>
                <th className="px-4 py-2.5">Material</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Qty</th>
                <th className="px-4 py-2.5">Participant</th>
                <th className="px-4 py-2.5">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(recentTxData?.items ?? []).map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-2.5 text-slate-500">{formatIstDateTime(t.transactionAt)}</td>
                  <td className="px-4 py-2.5 font-medium">{t.materialName}</td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={t.transactionType} />
                  </td>
                  <td className="px-4 py-2.5 font-semibold">{t.quantity}</td>
                  <td className="px-4 py-2.5">
                    {t.participantName ? `${t.participantName} (${t.participantCode})` : 'Inventory'}
                  </td>
                  <td className="px-4 py-2.5 text-slate-500">{t.remarks ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Admin: New Material Modal */}
      <Modal open={newMatOpen} onClose={() => setNewMatOpen(false)} title="Add Material Type">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMatMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label required>Material Name</Label>
            <Input
              value={newMat.name}
              onChange={(e) => setNewMat({ ...newMat, name: e.target.value })}
              placeholder="e.g. Blanket"
              required
            />
          </div>
          <div>
            <Label>Initial Stock Quantity</Label>
            <Input
              type="number"
              min={0}
              value={newMat.initialStock}
              onChange={(e) => setNewMat({ ...newMat, initialStock: Number(e.target.value) })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setNewMatOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMatMutation.isPending}>
              Add Material
            </Button>
          </div>
        </form>
      </Modal>

      {/* Admin: Stock Addition Modal */}
      <Modal open={stockOpen} onClose={() => setStockOpen(false)} title="Add Inventory Stock">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addStockMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label required>Material</Label>
            <Select
              value={stockForm.materialId}
              onChange={(e) => setStockForm({ ...stockForm, materialId: e.target.value })}
              required
            >
              <option value="">Select material...</option>
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} (Current avail: {m.availableStock})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label required>Quantity to Add</Label>
            <Input
              type="number"
              min={1}
              value={stockForm.quantity}
              onChange={(e) => setStockForm({ ...stockForm, quantity: Number(e.target.value) })}
              required
            />
          </div>
          <div>
            <Label>Remarks</Label>
            <Textarea
              value={stockForm.remarks}
              onChange={(e) => setStockForm({ ...stockForm, remarks: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setStockOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={addStockMutation.isPending}>
              Add Stock
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
