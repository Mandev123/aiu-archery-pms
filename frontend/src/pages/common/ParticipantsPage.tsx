import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type VisibilityState,
} from '@tanstack/react-table';
import {
  CheckCircle2,
  Columns3,
  Edit2,
  Eye,
  FileEdit,
  Hotel,
  LogIn,
  Printer,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  ALLOWED_CORRECTION_FIELDS,
  ARCHERY_CATEGORIES,
  GENDERS,
  MATERIAL_STATUSES,
  PARTICIPANT_TYPES,
  ROLES,
  STAY_STATUSES,
  VERIFICATION_STATUSES,
  formatIstDateTime,
  type ArcheryCategoryCode,
  type BedRecord,
  type HostelRecord,
  type PaginatedResponse,
  type ParticipantRecord,
  type RoomRecord,
  type UniversityRecord,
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
import { useAuthStore } from '@/stores/authStore';

export function ParticipantsPage(): JSX.Element {
  const user = useAuthStore((s) => s.user);
  const isAdmin = user?.role === ROLES.ADMIN;
  const qc = useQueryClient();

  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [search, setSearch] = useState('');
  const [universityId, setUniversityId] = useState('');
  const [gender, setGender] = useState('');
  const [participantType, setParticipantType] = useState('');
  const [category, setCategory] = useState('');
  const [hostelId, setHostelId] = useState('');
  const [roomId, setRoomId] = useState('');
  const [stayStatus, setStayStatus] = useState('');
  const [materialStatus, setMaterialStatus] = useState('');
  const [verificationStatus, setVerificationStatus] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [showColPicker, setShowColPicker] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});

  // Action Modals
  const [viewTarget, setViewTarget] = useState<ParticipantRecord | null>(null);
  const [editTarget, setEditTarget] = useState<ParticipantRecord | null>(null);
  const [allocTarget, setAllocTarget] = useState<ParticipantRecord | null>(null);
  const [corrTarget, setCorrTarget] = useState<ParticipantRecord | null>(null);

  const [editForm, setEditForm] = useState({
    universityId: '',
    fullName: '',
    contactNumber: '',
    emergencyContactNumber: '',
    email: '',
    gender: 'MALE',
    participantType: 'ATHLETE',
    categories: [] as ArcheryCategoryCode[],
    verificationStatus: 'PENDING',
    remarks: '',
  });
  const [allocForm, setAllocForm] = useState({ hostelId: '', roomId: '', bedId: '', remarks: '' });
  const [corrForm, setCorrForm] = useState({
    fieldName: 'fullName' as (typeof ALLOWED_CORRECTION_FIELDS)[number],
    requestedValue: '',
    reason: '',
  });

  const queryParams = useMemo(() => {
    const p = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      sortBy,
      sortDir,
    });
    if (search) p.set('search', search);
    if (universityId) p.set('universityId', universityId);
    if (gender) p.set('gender', gender);
    if (participantType) p.set('participantType', participantType);
    if (category) p.set('category', category);
    if (hostelId) p.set('hostelId', hostelId);
    if (roomId) p.set('roomId', roomId);
    if (stayStatus) p.set('stayStatus', stayStatus);
    if (materialStatus) p.set('materialStatus', materialStatus);
    if (verificationStatus) p.set('verificationStatus', verificationStatus);
    return p.toString();
  }, [
    page,
    pageSize,
    sortBy,
    sortDir,
    search,
    universityId,
    gender,
    participantType,
    category,
    hostelId,
    roomId,
    stayStatus,
    materialStatus,
    verificationStatus,
  ]);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['participants', queryParams],
    queryFn: () => apiRequest<PaginatedResponse<ParticipantRecord>>(`/participants?${queryParams}`),
  });

  const { data: universities = [] } = useQuery({
    queryKey: ['universities'],
    queryFn: () => apiRequest<UniversityRecord[]>('/universities'),
  });

  const { data: hostels = [] } = useQuery({
    queryKey: ['hostels'],
    queryFn: () => apiRequest<HostelRecord[]>('/hostels'),
  });

  const { data: filterRooms = [] } = useQuery({
    queryKey: ['rooms', hostelId],
    enabled: Boolean(hostelId),
    queryFn: () => apiRequest<RoomRecord[]>(`/rooms?hostelId=${hostelId}`),
  });

  const { data: modalRooms = [] } = useQuery({
    queryKey: ['rooms', allocForm.hostelId, 'available'],
    enabled: Boolean(allocForm.hostelId),
    queryFn: () => apiRequest<RoomRecord[]>(`/rooms?hostelId=${allocForm.hostelId}&onlyAvailable=true`),
  });

  const { data: modalBeds = [] } = useQuery({
    queryKey: ['beds', allocForm.roomId, 'available'],
    enabled: Boolean(allocForm.roomId),
    queryFn: () => apiRequest<BedRecord[]>(`/beds?roomId=${allocForm.roomId}&onlyAvailable=true`),
  });

  const verifyMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/participants/${id}/verify`, {
        method: 'POST',
        body: JSON.stringify({ status: 'VERIFIED' }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['participants'] });
      toast.success('Participant verified');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Verification failed'),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/participants/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['participants'] });
      toast.success('Participant archived');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Archive failed'),
  });

  const editMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/participants/${editTarget!.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...editForm,
          email: editForm.email.trim() || null,
          categories:
            editForm.participantType === PARTICIPANT_TYPES.ATHLETE ? editForm.categories : [],
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['participants'] });
      toast.success('Participant record updated');
      setEditTarget(null);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Update failed'),
  });

  const quickCheckInMutation = useMutation({
    mutationFn: (participantId: string) =>
      apiRequest('/check-in', {
        method: 'POST',
        body: JSON.stringify({ participantId, eventTimestamp: new Date().toISOString() }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['participants'] });
      qc.invalidateQueries({ queryKey: ['supervisor-dashboard'] });
      toast.success('Participant checked in');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Check-in failed'),
  });

  const allocMutation = useMutation({
    mutationFn: () =>
      apiRequest('/allocations', {
        method: 'POST',
        body: JSON.stringify({
          participantId: allocTarget!.id,
          hostelId: allocForm.hostelId,
          roomId: allocForm.roomId,
          bedId: allocForm.bedId || null,
          remarks: allocForm.remarks || null,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['participants'] });
      qc.invalidateQueries({ queryKey: ['hostels'] });
      toast.success('Accommodation allocated');
      setAllocTarget(null);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Allocation failed'),
  });

  const corrMutation = useMutation({
    mutationFn: () =>
      apiRequest('/corrections', {
        method: 'POST',
        body: JSON.stringify({
          participantId: corrTarget!.id,
          ...corrForm,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['corrections'] });
      toast.success('Correction request submitted to administrator');
      setCorrTarget(null);
      setCorrForm({ fieldName: 'fullName', requestedValue: '', reason: '' });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Request failed'),
  });

  const handleBulkVerify = async () => {
    const ids = Object.entries(selectedIds)
      .filter(([, checked]) => checked)
      .map(([id]) => id);
    if (ids.length === 0) return;
    await Promise.all(ids.map((id) => verifyMutation.mutateAsync(id)));
    setSelectedIds({});
  };

  const openEdit = (p: ParticipantRecord) => {
    setEditTarget(p);
    setEditForm({
      universityId: p.universityId,
      fullName: p.fullName,
      contactNumber: p.contactNumber,
      emergencyContactNumber: p.emergencyContactNumber,
      email: p.email ?? '',
      gender: p.gender,
      participantType: p.participantType,
      categories: p.categories,
      verificationStatus: p.verificationStatus,
      remarks: p.remarks ?? '',
    });
  };

  const columns = useMemo<ColumnDef<ParticipantRecord>[]>(
    () => [
      {
        id: 'select',
        header: () => null,
        cell: ({ row }) =>
          isAdmin ? (
            <input
              type="checkbox"
              checked={Boolean(selectedIds[row.original.id])}
              onChange={(e) =>
                setSelectedIds((prev) => ({ ...prev, [row.original.id]: e.target.checked }))
              }
              aria-label={`Select ${row.original.fullName}`}
            />
          ) : null,
      },
      {
        id: 'sno',
        header: 'S.No',
        cell: ({ row }) => (page - 1) * pageSize + row.index + 1,
      },
      {
        accessorKey: 'participantCode',
        header: 'Participant ID',
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-[#0F172A] dark:text-orange-300">
            {row.original.participantCode}
          </span>
        ),
      },
      {
        accessorKey: 'fullName',
        header: 'Name',
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-slate-900 dark:text-slate-100">
              {row.original.fullName}
            </p>
            <p className="text-[11px] text-slate-500">{row.original.contactNumber}</p>
          </div>
        ),
      },
      {
        accessorKey: 'universityName',
        header: 'University',
        cell: ({ row }) => (
          <span className="text-xs">{row.original.universityShortName ?? row.original.universityName}</span>
        ),
      },
      { accessorKey: 'gender', header: 'Gender' },
      {
        accessorKey: 'participantType',
        header: 'Role',
        cell: ({ row }) => (
          <span className="text-xs">{row.original.participantType.replace(/_/g, ' ')}</span>
        ),
      },
      {
        id: 'categories',
        header: 'Categories',
        cell: ({ row }) => (
          <span className="text-xs font-medium">
            {row.original.categories.length > 0 ? row.original.categories.join(', ') : '—'}
          </span>
        ),
      },
      {
        id: 'accommodation',
        header: 'Hostel / Room / Bed',
        cell: ({ row }) =>
          row.original.allocation ? (
            <div className="text-xs">
              <p className="font-medium">{row.original.allocation.hostelName}</p>
              <p className="text-slate-500">
                Rm {row.original.allocation.roomNumber}
                {row.original.allocation.bedNumber ? ` • ${row.original.allocation.bedNumber}` : ''}
              </p>
            </div>
          ) : (
            <span className="text-xs text-slate-400">Unallocated</span>
          ),
      },
      {
        id: 'stay',
        header: 'Stay & Timestamps (IST)',
        cell: ({ row }) => (
          <div className="space-y-1">
            <StatusBadge status={row.original.stay?.status ?? 'NOT_CHECKED_IN'} />
            {row.original.stay?.checkInAt && (
              <p className="text-[10px] text-slate-500">
                In: {formatIstDateTime(row.original.stay.checkInAt)}
              </p>
            )}
          </div>
        ),
      },
      {
        id: 'materials',
        header: 'Materials',
        cell: ({ row }) => (
          <StatusBadge status={row.original.materialSummary?.overallStatus ?? 'NOT_ISSUED'} />
        ),
      },
      {
        id: 'verification',
        header: 'Verification',
        cell: ({ row }) => <StatusBadge status={row.original.verificationStatus} />,
      },
      {
        id: 'syncStatus',
        header: 'Sync',
        cell: ({ row }) => <StatusBadge status={row.original.syncStatus} />,
      },
      {
        id: 'actions',
        header: 'Actions',
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" onClick={() => setViewTarget(p)} title="View / Print">
                <Eye className="h-3.5 w-3.5" />
              </Button>
              {isAdmin ? (
                <>
                  <Button variant="ghost" size="sm" onClick={() => openEdit(p)} title="Edit">
                    <Edit2 className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setAllocTarget(p);
                      setAllocForm({
                        hostelId: p.allocation?.hostelId ?? '',
                        roomId: p.allocation?.roomId ?? '',
                        bedId: p.allocation?.bedId ?? '',
                        remarks: '',
                      });
                    }}
                    title="Allocate / Change Accommodation"
                  >
                    <Hotel className="h-3.5 w-3.5" />
                  </Button>
                  {p.verificationStatus !== 'VERIFIED' && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => verifyMutation.mutate(p.id)}
                      title="Verify"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#16A34A]" />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      if (window.confirm(`Archive participant ${p.fullName}?`)) {
                        archiveMutation.mutate(p.id);
                      }
                    }}
                    title="Archive"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                  </Button>
                </>
              ) : (
                <>
                  {!p.allocation && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setAllocTarget(p);
                        setAllocForm({ hostelId: '', roomId: '', bedId: '', remarks: '' });
                      }}
                      title="Allocate Initial Accommodation"
                    >
                      <Hotel className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  {(!p.stay || p.stay.status === 'NOT_CHECKED_IN') && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => quickCheckInMutation.mutate(p.id)}
                      title="Record Check-In"
                    >
                      <LogIn className="h-3.5 w-3.5 text-[#16A34A]" />
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setCorrTarget(p);
                      setCorrForm({ fieldName: 'fullName', requestedValue: '', reason: '' });
                    }}
                  >
                    <FileEdit className="h-3.5 w-3.5" /> Request Correction
                  </Button>
                </>
              )}
            </div>
          );
        },
      },
    ],
    [
      isAdmin,
      page,
      pageSize,
      selectedIds,
      archiveMutation,
      quickCheckInMutation,
      verifyMutation,
    ]
  );

  const table = useReactTable({
    data: data?.items ?? [],
    columns,
    state: { columnVisibility },
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
  });

  const selectedCount = Object.values(selectedIds).filter(Boolean).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900 dark:text-white">
            {isAdmin ? 'All Participants Directory' : 'My University Participants'}
          </h1>
          <p className="text-xs text-slate-500">
            Server-paginated participant management with real-time stay, room, and material status
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isAdmin && selectedCount > 0 && (
            <Button variant="success" size="sm" onClick={handleBulkVerify}>
              <CheckCircle2 className="h-4 w-4" /> Verify Selected ({selectedCount})
            </Button>
          )}
          <div className="relative">
            <Button variant="outline" size="sm" onClick={() => setShowColPicker((v) => !v)}>
              <Columns3 className="h-4 w-4" /> Columns
            </Button>
            {showColPicker && (
              <div className="absolute right-0 z-20 mt-2 w-52 rounded-lg border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                {table.getAllLeafColumns().map((col) => (
                  <label key={col.id} className="flex items-center gap-2 py-1 text-xs">
                    <input
                      type="checkbox"
                      checked={col.getIsVisible()}
                      onChange={col.getToggleVisibilityHandler()}
                    />
                    <span>{typeof col.columnDef.header === 'string' ? col.columnDef.header : col.id}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search ID, name, phone, university..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          {isAdmin && (
            <Select
              value={universityId}
              onChange={(e) => {
                setUniversityId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Universities</option>
              {universities.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.shortName}
                </option>
              ))}
            </Select>
          )}
          <Select
            value={participantType}
            onChange={(e) => {
              setParticipantType(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Roles</option>
            {Object.values(PARTICIPANT_TYPES).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
          <Select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Categories</option>
            {Object.values(ARCHERY_CATEGORIES).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <Select
            value={gender}
            onChange={(e) => {
              setGender(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Genders</option>
            {Object.values(GENDERS).map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </Select>
          <Select
            value={hostelId}
            onChange={(e) => {
              setHostelId(e.target.value);
              setRoomId('');
              setPage(1);
            }}
          >
            <option value="">All Hostels</option>
            {hostels.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </Select>
          <Select
            value={roomId}
            disabled={!hostelId}
            onChange={(e) => {
              setRoomId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Rooms</option>
            {filterRooms.map((r) => (
              <option key={r.id} value={r.id}>
                Room {r.roomNumber}
              </option>
            ))}
          </Select>
          <Select
            value={stayStatus}
            onChange={(e) => {
              setStayStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Check-in Statuses</option>
            {Object.values(STAY_STATUSES).map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, ' ')}
              </option>
            ))}
          </Select>
          <Select
            value={materialStatus}
            onChange={(e) => {
              setMaterialStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Material Statuses</option>
            {Object.values(MATERIAL_STATUSES).map((m) => (
              <option key={m} value={m}>
                {m.replace(/_/g, ' ')}
              </option>
            ))}
          </Select>
          <Select
            value={verificationStatus}
            onChange={(e) => {
              setVerificationStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Verification</option>
            {Object.values(VERIFICATION_STATUSES).map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </Select>
          <Select
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [col, dir] = e.target.value.split(':');
              setSortBy(col || 'createdAt');
              setSortDir((dir as 'asc' | 'desc') || 'desc');
            }}
          >
            <option value="createdAt:desc">Newest First</option>
            <option value="fullName:asc">Name (A-Z)</option>
            <option value="participantCode:asc">ID (Ascending)</option>
            <option value="universityName:asc">University (A-Z)</option>
          </Select>
        </div>
      </Card>

      {/* Desktop Table & Mobile Cards */}
      <Card>
        {isLoading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : error ? (
          <div className="p-8 text-center">
            <p className="text-sm text-[#DC2626]">
              {error instanceof Error ? error.message : 'Failed to load participants'}
            </p>
            <Button className="mt-3" onClick={() => refetch()}>
              Retry
            </Button>
          </div>
        ) : !data || data.items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            <Users className="mx-auto mb-2 h-8 w-8 text-slate-400" />
            No participants found matching your filters.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                  {table.getHeaderGroups().map((hg) => (
                    <tr key={hg.id}>
                      {hg.headers.map((h) => (
                        <th key={h.id} className="px-3 py-3 font-semibold">
                          {flexRender(h.column.columnDef.header, h.getContext())}
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {table.getRowModel().rows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="px-3 py-2.5">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Layout */}
            <div className="divide-y divide-slate-100 md:hidden dark:divide-slate-800">
              {data.items.map((p) => (
                <div key={p.id} className="space-y-2 p-4 text-xs">
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="font-mono font-bold text-[#F97316]">{p.participantCode}</span>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {p.fullName}
                      </p>
                      <p className="text-slate-500">{p.universityShortName ?? p.universityName}</p>
                    </div>
                    <StatusBadge status={p.stay?.status ?? 'NOT_CHECKED_IN'} />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <StatusBadge status={p.participantType} />
                    <StatusBadge status={p.verificationStatus} />
                    <StatusBadge status={p.materialSummary?.overallStatus ?? 'NOT_ISSUED'} />
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <Button variant="outline" size="sm" onClick={() => setViewTarget(p)}>
                      Details
                    </Button>
                    {isAdmin ? (
                      <Button variant="outline" size="sm" onClick={() => openEdit(p)}>
                        Edit
                      </Button>
                    ) : (
                      <Button variant="outline" size="sm" onClick={() => setCorrTarget(p)}>
                        Correction
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Pagination */}
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs dark:border-slate-800">
              <span>
                Page {data.page} of {data.totalPages} ({data.total} total)
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= data.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>

      {/* View / Print Detail Modal */}
      <Modal
        open={Boolean(viewTarget)}
        onClose={() => setViewTarget(null)}
        title={viewTarget?.fullName ?? ''}
        subtitle={`${viewTarget?.participantCode} • ${viewTarget?.universityName ?? ''}`}
        maxWidth="max-w-2xl"
      >
        {viewTarget && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-4 dark:bg-slate-800">
              <div>
                <span className="text-slate-500">Gender / Type</span>
                <p className="font-semibold">
                  {viewTarget.gender} • {viewTarget.participantType}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Categories</span>
                <p className="font-semibold">{viewTarget.categories.join(', ') || '—'}</p>
              </div>
              <div>
                <span className="text-slate-500">Contact / Emergency</span>
                <p className="font-semibold">
                  {viewTarget.contactNumber} / {viewTarget.emergencyContactNumber}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Accommodation</span>
                <p className="font-semibold">
                  {viewTarget.allocation
                    ? `${viewTarget.allocation.hostelName}, Room ${viewTarget.allocation.roomNumber} (${
                        viewTarget.allocation.bedNumber ?? 'No Bed'
                      })`
                    : 'Not Allocated'}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Check-in (IST)</span>
                <p className="font-semibold">{formatIstDateTime(viewTarget.stay?.checkInAt)}</p>
              </div>
              <div>
                <span className="text-slate-500">Check-out (IST)</span>
                <p className="font-semibold">{formatIstDateTime(viewTarget.stay?.checkOutAt)}</p>
              </div>
              <div>
                <span className="text-slate-500">Version / Lock</span>
                <p className="font-semibold">
                  v{viewTarget.version} • {viewTarget.isLocked ? 'Locked for Supervisor' : 'Unlocked'}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Created (IST)</span>
                <p className="font-semibold">{formatIstDateTime(viewTarget.createdAt)}</p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" /> Print Pass
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Admin Edit Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit Participant — ${editTarget?.participantCode ?? ''}`}
        maxWidth="max-w-xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            editMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label required>University</Label>
            <Select
              value={editForm.universityId}
              onChange={(e) => setEditForm({ ...editForm, universityId: e.target.value })}
              required
            >
              {universities.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} ({u.code})
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label required>Full Name</Label>
              <Input
                value={editForm.fullName}
                onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                required
              />
            </div>
            <div>
              <Label>Email</Label>
              <Input
                type="email"
                value={editForm.email}
                onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label required>Contact Number</Label>
              <Input
                value={editForm.contactNumber}
                onChange={(e) => setEditForm({ ...editForm, contactNumber: e.target.value })}
                required
              />
            </div>
            <div>
              <Label required>Emergency Contact</Label>
              <Input
                value={editForm.emergencyContactNumber}
                onChange={(e) =>
                  setEditForm({ ...editForm, emergencyContactNumber: e.target.value })
                }
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label>Gender</Label>
              <Select
                value={editForm.gender}
                onChange={(e) => setEditForm({ ...editForm, gender: e.target.value })}
              >
                {Object.values(GENDERS).map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Participant Type</Label>
              <Select
                value={editForm.participantType}
                onChange={(e) => {
                  const val = e.target.value;
                  setEditForm({
                    ...editForm,
                    participantType: val,
                    categories: val === PARTICIPANT_TYPES.ATHLETE ? editForm.categories : [],
                  });
                }}
              >
                {Object.values(PARTICIPANT_TYPES).map((pt) => (
                  <option key={pt} value={pt}>
                    {pt}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Verification</Label>
              <Select
                value={editForm.verificationStatus}
                onChange={(e) => setEditForm({ ...editForm, verificationStatus: e.target.value })}
              >
                {Object.values(VERIFICATION_STATUSES).map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          {editForm.participantType === PARTICIPANT_TYPES.ATHLETE && (
            <div>
              <Label required>Archery Categories</Label>
              <div className="flex flex-wrap gap-3">
                {Object.values(ARCHERY_CATEGORIES).map((cat) => {
                  const checked = editForm.categories.includes(cat);
                  return (
                    <label key={cat} className="flex items-center gap-1.5 text-xs font-medium">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setEditForm((prev) => ({
                            ...prev,
                            categories: checked
                              ? prev.categories.filter((c) => c !== cat)
                              : [...prev.categories, cat],
                          }))
                        }
                      />
                      <span>{cat}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
          <div>
            <Label>Remarks</Label>
            <Textarea
              value={editForm.remarks}
              onChange={(e) => setEditForm({ ...editForm, remarks: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={editMutation.isPending}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      {/* Admin Allocation Modal */}
      <Modal
        open={Boolean(allocTarget)}
        onClose={() => setAllocTarget(null)}
        title={`Allocate Accommodation — ${allocTarget?.fullName ?? ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            allocMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label required>Hostel</Label>
            <Select
              value={allocForm.hostelId}
              onChange={(e) => setAllocForm({ ...allocForm, hostelId: e.target.value, roomId: '', bedId: '' })}
              required
            >
              <option value="">Select Hostel...</option>
              {hostels.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} ({h.availableBeds ?? 0} beds free)
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label required>Available Room</Label>
            <Select
              value={allocForm.roomId}
              disabled={!allocForm.hostelId}
              onChange={(e) => setAllocForm({ ...allocForm, roomId: e.target.value, bedId: '' })}
              required
            >
              <option value="">Select Room...</option>
              {modalRooms.map((r) => (
                <option key={r.id} value={r.id}>
                  Room {r.roomNumber} ({r.maxCapacity - r.occupiedCapacity} free)
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Available Bed</Label>
            <Select
              value={allocForm.bedId}
              disabled={!allocForm.roomId}
              onChange={(e) => setAllocForm({ ...allocForm, bedId: e.target.value })}
            >
              <option value="">Auto-assign available bed</option>
              {modalBeds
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
              value={allocForm.remarks}
              onChange={(e) => setAllocForm({ ...allocForm, remarks: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAllocTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={allocMutation.isPending}>
              Confirm Allocation
            </Button>
          </div>
        </form>
      </Modal>

      {/* Supervisor Correction Request Modal */}
      <Modal
        open={Boolean(corrTarget)}
        onClose={() => setCorrTarget(null)}
        title={`Request Record Correction — ${corrTarget?.participantCode ?? ''}`}
        subtitle="Submitted participant records are locked. Admin approval is required."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            corrMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label required>Field Requiring Correction</Label>
            <Select
              value={corrForm.fieldName}
              onChange={(e) =>
                setCorrForm({
                  ...corrForm,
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
              value={corrForm.requestedValue}
              onChange={(e) => setCorrForm({ ...corrForm, requestedValue: e.target.value })}
              required
            />
          </div>
          <div>
            <Label required>Reason for Correction</Label>
            <Textarea
              value={corrForm.reason}
              onChange={(e) => setCorrForm({ ...corrForm, reason: e.target.value })}
              minLength={5}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCorrTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="accent" disabled={corrMutation.isPending}>
              Submit Request
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
