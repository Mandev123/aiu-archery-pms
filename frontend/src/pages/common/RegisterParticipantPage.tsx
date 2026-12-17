import React, { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Upload,
  UserPlus,
  WifiOff,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  ARCHERY_CATEGORIES,
  GENDERS,
  PARTICIPANT_TYPES,
  ROLES,
  type ArcheryCategoryCode,
  type BedRecord,
  type Gender,
  type HostelRecord,
  type MaterialRecord,
  type ParticipantRecord,
  type ParticipantType,
  type RoomRecord,
  type UniversityRecord,
} from '@aiu-pms/shared';
import { StatusBadge } from '@/components/common/StatusBadge';
import {
  Button,
  Card,
  CardHeader,
  Input,
  Label,
  Select,
  Textarea,
} from '@/components/ui/primitives';
import { apiDownloadBlob, apiRequest } from '@/services/apiClient';
import { queueOfflineOperation } from '@/services/offlineDb';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';

interface ParsedImportRow {
  rowNumber: number;
  universityCode: string;
  fullName: string;
  gender: string;
  contactNumber: string;
  emergencyContactNumber: string;
  email: string;
  participantType: string;
  categories: string[];
  remarks: string;
  valid: boolean;
  errors: string[];
  resolvedUniversityId?: string;
  isDuplicate?: boolean;
}

export function RegisterParticipantPage(): JSX.Element {
  const user = useAuthStore((s) => s.user);
  const isOnline = useUiStore((s) => s.isOnline);
  const qc = useQueryClient();
  const isSupervisor = user?.role === ROLES.SUPERVISOR;

  const [tab, setTab] = useState<'single' | 'bulk'>('single');
  const [step, setStep] = useState<'edit' | 'review' | 'success'>('edit');
  const [createdParticipant, setCreatedParticipant] = useState<ParticipantRecord | null>(null);
  const [queuedOfflineNotice, setQueuedOfflineNotice] = useState(false);

  // Single form state
  const [universityId, setUniversityId] = useState(user?.universityId ?? '');
  const [otherUniversityName, setOtherUniversityName] = useState('');
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<Gender>(GENDERS.MALE);
  const [contactNumber, setContactNumber] = useState('');
  const [emergencyContactNumber, setEmergencyContactNumber] = useState('');
  const [email, setEmail] = useState('');
  const [participantType, setParticipantType] = useState<ParticipantType>(PARTICIPANT_TYPES.ATHLETE);
  const [categories, setCategories] = useState<ArcheryCategoryCode[]>([]);
  const [remarks, setRemarks] = useState('');

  // Accommodation state (Section C)
  const [allocateNow, setAllocateNow] = useState(false);
  const [hostelId, setHostelId] = useState('');
  const [roomId, setRoomId] = useState('');
  const [bedId, setBedId] = useState('');
  const [expectedArrivalDate, setExpectedArrivalDate] = useState('');
  const [expectedDepartureDate, setExpectedDepartureDate] = useState('');
  const [accRemarks, setAccRemarks] = useState('');

  // Initial Materials state (Section D)
  const [materialQty, setMaterialQty] = useState<Record<string, number>>({});

  // Bulk import state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [importPreview, setImportPreview] = useState<{
    totalRows: number;
    validCount: number;
    invalidCount: number;
    rows: ParsedImportRow[];
  } | null>(null);

  const { data: universities = [] } = useQuery({
    queryKey: ['universities', 'active'],
    queryFn: () => apiRequest<UniversityRecord[]>('/universities?activeOnly=true'),
  });

  const { data: hostels = [] } = useQuery({
    queryKey: ['hostels'],
    queryFn: () => apiRequest<HostelRecord[]>('/hostels'),
  });

  const { data: availableRooms = [] } = useQuery({
    queryKey: ['rooms', hostelId, 'available'],
    enabled: allocateNow && Boolean(hostelId),
    queryFn: () => apiRequest<RoomRecord[]>(`/rooms?hostelId=${hostelId}&onlyAvailable=true`),
  });

  const { data: availableBeds = [] } = useQuery({
    queryKey: ['beds', roomId, 'available'],
    enabled: allocateNow && Boolean(roomId),
    queryFn: () => apiRequest<BedRecord[]>(`/beds?roomId=${roomId}&onlyAvailable=true`),
  });

  const { data: materials = [] } = useQuery({
    queryKey: ['materials'],
    queryFn: () => apiRequest<MaterialRecord[]>('/materials'),
  });

  const toggleCategory = (code: ArcheryCategoryCode) => {
    setCategories((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const buildPayload = () => {
    const initialMaterials = Object.entries(materialQty)
      .filter(([, qty]) => qty > 0)
      .map(([materialId, quantity]) => ({
        materialId,
        quantity,
        condition: 'GOOD' as const,
      }));

    const selectedUniv = universities.find((u) => u.id === universityId);
    const otherPrefix =
      !isSupervisor && selectedUniv?.code === 'OTHER' && otherUniversityName.trim()
        ? `University: ${otherUniversityName.trim()}`
        : '';
    const mergedRemarks = [otherPrefix, remarks.trim()].filter(Boolean).join(' | ') || null;

    return {
      universityId: isSupervisor ? user?.universityId ?? undefined : universityId,
      fullName: fullName.trim(),
      gender,
      contactNumber: contactNumber.trim(),
      emergencyContactNumber: emergencyContactNumber.trim(),
      email: email.trim() || null,
      participantType,
      categories: participantType === PARTICIPANT_TYPES.ATHLETE ? categories : [],
      remarks: mergedRemarks,
      accommodation:
        allocateNow && hostelId && roomId
          ? {
              hostelId,
              roomId,
              bedId: bedId || null,
              expectedArrivalDate: expectedArrivalDate || null,
              expectedDepartureDate: expectedDepartureDate || null,
              remarks: accRemarks.trim() || null,
            }
          : null,
      initialMaterials,
    };
  };

  const submitMutation = useMutation({
    mutationFn: async () => {
      const payload = buildPayload();
      if (!isOnline) {
        await queueOfflineOperation({
          clientOperationId: crypto.randomUUID(),
          operationType: 'REGISTER_PARTICIPANT',
          endpoint: '/participants',
          method: 'POST',
          payload,
          displaySummary: `Register ${payload.fullName}`,
        });
        return null;
      }
      return apiRequest<ParticipantRecord>('/participants', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (data) => {
      if (!data) {
        setQueuedOfflineNotice(true);
        setCreatedParticipant(null);
        setStep('success');
        toast.warning('Browser offline: registration queued in IndexedDB (Pending Sync)');
        return;
      }
      setQueuedOfflineNotice(false);
      setCreatedParticipant(data);
      setStep('success');
      qc.invalidateQueries({ queryKey: ['participants'] });
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
      qc.invalidateQueries({ queryKey: ['supervisor-dashboard'] });
      toast.success(`Participant registered (${data.participantCode})`);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Registration failed'),
  });

  const handleReview = (e: React.FormEvent) => {
    e.preventDefault();
    const effUniv = isSupervisor ? user?.universityId : universityId;
    if (!effUniv) {
      toast.error('Select a university');
      return;
    }
    if (participantType === PARTICIPANT_TYPES.ATHLETE && categories.length === 0) {
      toast.error('Select at least one archery category for athletes');
      return;
    }
    if (allocateNow && (!hostelId || !roomId)) {
      toast.error('Select both hostel and room when allocating accommodation');
      return;
    }
    setStep('review');
  };

  const resetForm = () => {
    setFullName('');
    setContactNumber('');
    setEmergencyContactNumber('');
    setEmail('');
    setCategories([]);
    setRemarks('');
    setAllocateNow(false);
    setHostelId('');
    setRoomId('');
    setBedId('');
    setMaterialQty({});
    setCreatedParticipant(null);
    setQueuedOfflineNotice(false);
    setStep('edit');
  };

  const previewMutation = useMutation({
    mutationFn: async (file: File) => {
      setSelectedFileName(file.name);
      setUploadError(null);
      const fd = new FormData();
      fd.append('file', file);
      return apiRequest<NonNullable<typeof importPreview>>('/participants/import/preview', {
        method: 'POST',
        body: fd,
      });
    },
    onSuccess: (data) => {
      setImportPreview(data);
      toast.info(`Parsed ${data.totalRows} row(s): ${data.validCount} valid, ${data.invalidCount} invalid`);
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Preview failed';
      setUploadError(msg);
      toast.error(msg);
    },
  });

  const confirmImportMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ importedCount: number }>('/participants/import/confirm', {
        method: 'POST',
        body: JSON.stringify({ rows: importPreview?.rows ?? [] }),
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['participants'] });
      toast.success(`Imported ${res.importedCount} participant(s) successfully`);
      setImportPreview(null);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Import failed'),
  });

  const handleDownloadTemplate = async () => {
    try {
      const { blob, filename } = await apiDownloadBlob('/participants/import/template');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Download failed');
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900 dark:text-white">
            Participant Registration
          </h1>
          <p className="text-xs text-slate-500">
            Register athletes, coaches, team managers, and supporting staff
          </p>
        </div>
        <div className="flex rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setTab('single')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === 'single' ? 'bg-[#0F172A] text-white' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <UserPlus className="mr-1 inline h-3.5 w-3.5" /> Single Form
          </button>
          <button
            type="button"
            onClick={() => setTab('bulk')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === 'bulk' ? 'bg-[#0F172A] text-white' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <FileSpreadsheet className="mr-1 inline h-3.5 w-3.5" /> Bulk Excel / CSV Import
          </button>
        </div>
      </div>

      {isSupervisor && !user?.universityId && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
          <div>
            <p className="font-semibold">University Assignment Pending</p>
            <p className="mt-0.5">
              Your supervisor account does not have an assigned university yet. An administrator must
              assign your university in Supervisor Management before you can submit registrations.
            </p>
          </div>
        </div>
      )}

      {tab === 'single' ? (
        step === 'success' ? (
          <Card className="p-8 text-center">
            {queuedOfflineNotice ? (
              <WifiOff className="mx-auto h-12 w-12 text-[#F59E0B]" />
            ) : (
              <CheckCircle2 className="mx-auto h-12 w-12 text-[#16A34A]" />
            )}
            <h2 className="mt-3 font-heading text-xl font-bold">
              {queuedOfflineNotice
                ? 'Saved to Offline Queue (Pending Server Sync)'
                : 'Participant Registered & Locked'}
            </h2>
            {createdParticipant && (
              <div className="mx-auto mt-4 max-w-md rounded-lg bg-slate-50 p-4 text-left text-xs dark:bg-slate-800">
                <p>
                  <span className="text-slate-500">Participant ID:</span>{' '}
                  <span className="font-mono font-bold text-[#F97316]">
                    {createdParticipant.participantCode}
                  </span>
                </p>
                <p className="mt-1">
                  <span className="text-slate-500">Full Name:</span> {createdParticipant.fullName}
                </p>
                <p className="mt-1">
                  <span className="text-slate-500">University:</span>{' '}
                  {createdParticipant.universityName}
                </p>
                {createdParticipant.allocation && (
                  <p className="mt-1">
                    <span className="text-slate-500">Accommodation:</span>{' '}
                    {createdParticipant.allocation.hostelName} — Room{' '}
                    {createdParticipant.allocation.roomNumber}
                    {createdParticipant.allocation.bedNumber
                      ? ` (${createdParticipant.allocation.bedNumber})`
                      : ''}
                  </p>
                )}
              </div>
            )}
            <div className="mt-6 flex justify-center gap-3">
              <Button variant="accent" onClick={resetForm}>
                Register Another Participant
              </Button>
            </div>
          </Card>
        ) : step === 'review' ? (
          <Card>
            <CardHeader
              title="Review & Confirm Registration"
              description="Once submitted, record details are locked against supervisor editing."
            />
            <div className="space-y-4 p-5 text-sm">
              <div className="grid grid-cols-1 gap-3 rounded-lg bg-slate-50 p-4 sm:grid-cols-2 dark:bg-slate-800/60">
                <div>
                  <span className="text-xs text-slate-500">University</span>
                  <p className="font-medium">
                    {isSupervisor
                      ? user?.universityName
                      : universities.find((u) => u.id === universityId)?.fullName}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Full Name</span>
                  <p className="font-medium">{fullName}</p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Gender & Type</span>
                  <p className="font-medium">
                    {gender} • {participantType}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Contact / Emergency</span>
                  <p className="font-medium">
                    {contactNumber} / {emergencyContactNumber}
                  </p>
                </div>
                {participantType === PARTICIPANT_TYPES.ATHLETE && (
                  <div>
                    <span className="text-xs text-slate-500">Archery Categories</span>
                    <p className="font-medium">{categories.join(', ')}</p>
                  </div>
                )}
                <div>
                  <span className="text-xs text-slate-500">Accommodation</span>
                  <p className="font-medium">
                    {allocateNow
                      ? `${hostels.find((h) => h.id === hostelId)?.name ?? ''} / Room ${
                          availableRooms.find((r) => r.id === roomId)?.roomNumber ?? ''
                        }`
                      : 'Pending allocation'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                <Lock className="h-4 w-4 shrink-0" />
                <span>
                  Confirming will generate a unique Participant ID, lock this record against
                  supervisor edits, and write an append-only audit log entry.
                </span>
              </div>

              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setStep('edit')}>
                  Back to Edit
                </Button>
                <Button
                  variant="accent"
                  onClick={() => submitMutation.mutate()}
                  disabled={submitMutation.isPending}
                >
                  {submitMutation.isPending ? 'Submitting...' : 'Confirm & Submit Registration'}
                </Button>
              </div>
            </div>
          </Card>
        ) : (
          <form onSubmit={handleReview} className="space-y-6">
            {/* Section A: Personal Details */}
            <Card>
              <CardHeader title="Section A: Personal Details" />
              <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Label required>University</Label>
                  {isSupervisor ? (
                    <Input value={user?.universityName ?? ''} disabled />
                  ) : (
                    <>
                      <Select
                        value={universityId}
                        onChange={(e) => setUniversityId(e.target.value)}
                        required
                      >
                        <option value="">Select University...</option>
                        {universities.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.code === 'OTHER' ? 'Other' : `${u.fullName} (${u.code})`}
                          </option>
                        ))}
                      </Select>
                      {universities.find((u) => u.id === universityId)?.code === 'OTHER' && (
                        <div className="mt-2">
                          <Label>Specify Other University Name</Label>
                          <Input
                            value={otherUniversityName}
                            onChange={(e) => setOtherUniversityName(e.target.value)}
                            placeholder="Enter university name"
                          />
                        </div>
                      )}
                    </>
                  )}
                </div>
                <div>
                  <Label required>Full Name</Label>
                  <Input
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter full name"
                    required
                  />
                </div>
                <div>
                  <Label required>Gender</Label>
                  <Select value={gender} onChange={(e) => setGender(e.target.value as Gender)}>
                    {Object.values(GENDERS).map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label required>Contact Number</Label>
                  <Input
                    type="tel"
                    value={contactNumber}
                    onChange={(e) => setContactNumber(e.target.value)}
                    placeholder="+91-9876543210"
                    required
                  />
                </div>
                <div>
                  <Label required>Emergency Contact Number</Label>
                  <Input
                    type="tel"
                    value={emergencyContactNumber}
                    onChange={(e) => setEmergencyContactNumber(e.target.value)}
                    placeholder="+91-9876543211"
                    required
                  />
                </div>
                <div>
                  <Label>Email Address (Optional)</Label>
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="participant@university.edu"
                  />
                </div>
                <div>
                  <Label required>Participant Type</Label>
                  <Select
                    value={participantType}
                    onChange={(e) => {
                      const val = e.target.value as ParticipantType;
                      setParticipantType(val);
                      if (val !== PARTICIPANT_TYPES.ATHLETE) setCategories([]);
                    }}
                  >
                    {Object.values(PARTICIPANT_TYPES).map((pt) => (
                      <option key={pt} value={pt}>
                        {pt.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="sm:col-span-2">
                  <Label>Remarks</Label>
                  <Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} />
                </div>
              </div>
            </Card>

            {/* Section B: Sports Details */}
            <Card>
              <CardHeader
                title="Section B: Sports Details"
                description={
                  participantType === PARTICIPANT_TYPES.ATHLETE
                    ? 'Select one or more archery divisions for this athlete.'
                    : 'Archery categories are disabled for non-athlete participants.'
                }
              />
              <div className="flex flex-wrap gap-3 p-5">
                {Object.values(ARCHERY_CATEGORIES).map((cat) => {
                  const disabled = participantType !== PARTICIPANT_TYPES.ATHLETE;
                  const checked = categories.includes(cat);
                  return (
                    <label
                      key={cat}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-medium ${
                        disabled
                          ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 dark:border-slate-800 dark:bg-slate-800/50'
                          : checked
                            ? 'border-[#F97316] bg-orange-50 text-[#0F172A] dark:bg-orange-950/40 dark:text-white'
                            : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={checked}
                        onChange={() => toggleCategory(cat)}
                        className="h-4 w-4 accent-[#F97316]"
                      />
                      <span>{cat}</span>
                    </label>
                  );
                })}
              </div>
            </Card>

            {/* Section C: Accommodation Details */}
            <Card>
              <CardHeader
                title="Section C: Accommodation Details (Optional at Registration)"
                action={
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={allocateNow}
                      onChange={(e) => setAllocateNow(e.target.checked)}
                      className="h-4 w-4 accent-[#F97316]"
                    />
                    Allocate Room & Bed Now
                  </label>
                }
              />
              {allocateNow && (
                <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-3">
                  <div>
                    <Label required>Hostel</Label>
                    <Select
                      value={hostelId}
                      onChange={(e) => {
                        setHostelId(e.target.value);
                        setRoomId('');
                        setBedId('');
                      }}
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
                      value={roomId}
                      disabled={!hostelId}
                      onChange={(e) => {
                        setRoomId(e.target.value);
                        setBedId('');
                      }}
                    >
                      <option value="">Select Room...</option>
                      {availableRooms.map((r) => (
                        <option key={r.id} value={r.id}>
                          Room {r.roomNumber} ({r.maxCapacity - r.occupiedCapacity} free)
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <Label>Available Bed (A / B)</Label>
                    <Select value={bedId} disabled={!roomId} onChange={(e) => setBedId(e.target.value)}>
                      <option value="">Auto-assign available bed</option>
                      {availableBeds
                        .filter((b) => b.bedNumber === 'A' || b.bedNumber === 'B')
                        .map((b) => (
                          <option key={b.id} value={b.id}>
                            Bed {b.bedNumber}
                          </option>
                        ))}
                    </Select>
                  </div>
                  <div>
                    <Label>Expected Arrival Date</Label>
                    <Input
                      type="date"
                      value={expectedArrivalDate}
                      onChange={(e) => setExpectedArrivalDate(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label>Expected Departure Date</Label>
                    <Input
                      type="date"
                      value={expectedDepartureDate}
                      onChange={(e) => setExpectedDepartureDate(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label>Accommodation Remarks</Label>
                    <Input value={accRemarks} onChange={(e) => setAccRemarks(e.target.value)} />
                  </div>
                </div>
              )}
            </Card>

            {/* Section D: Materials Provided */}
            <Card>
              <CardHeader
                title="Section D: Initial Materials Provided (Optional)"
                description="Specify quantities to issue immediately upon registration"
              />
              <div className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2 md:grid-cols-4">
                {materials.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                  >
                    <p className="text-xs font-semibold">{m.name}</p>
                    <p className="mb-2 text-[11px] text-slate-500">
                      Available: {m.availableStock}
                    </p>
                    <Input
                      type="number"
                      min={0}
                      max={Math.min(20, m.availableStock)}
                      value={materialQty[m.id] ?? 0}
                      onChange={(e) =>
                        setMaterialQty((prev) => ({ ...prev, [m.id]: Number(e.target.value) }))
                      }
                    />
                  </div>
                ))}
              </div>
            </Card>

            <div className="flex justify-end">
              <Button type="submit" variant="accent" size="lg">
                Review Registration
              </Button>
            </div>
          </form>
        )
      ) : (
        <Card>
          <CardHeader
            title="Bulk Participant Import (Excel / CSV)"
            description="Download the template, upload your file, inspect row-level validation, and confirm."
            action={
              <Button variant="outline" size="sm" onClick={handleDownloadTemplate}>
                <Download className="h-4 w-4" /> Download Template
              </Button>
            }
          />
          <div className="space-y-4 p-5">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) previewMutation.mutate(file);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
                isDragging
                  ? 'border-[#F97316] bg-orange-50/50 dark:bg-orange-950/20'
                  : 'border-slate-300 hover:border-[#F97316] dark:border-slate-700'
              }`}
            >
              <Upload className="h-8 w-8 text-slate-400" />
              <p className="mt-2 text-sm font-medium">
                {previewMutation.isPending
                  ? `Uploading & validating ${selectedFileName ?? 'file'}...`
                  : selectedFileName
                    ? `Selected: ${selectedFileName}`
                    : 'Drag & drop or click to select Excel (.xlsx) or CSV (.csv) file'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {isSupervisor
                  ? 'Note: Your assigned university will be enforced on all imported rows.'
                  : 'Ensure universityCode matches existing active universities.'}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3"
                disabled={previewMutation.isPending}
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
              >
                Choose Excel / CSV File
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) previewMutation.mutate(file);
                  e.target.value = '';
                }}
              />
            </div>

            {uploadError && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-[#DC2626] dark:border-red-900 dark:bg-red-950/40">
                {uploadError}
              </div>
            )}

            {importPreview && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800">
                  <span>
                    Total: <strong>{importPreview.totalRows}</strong> • Valid:{' '}
                    <strong className="text-[#16A34A]">{importPreview.validCount}</strong> •
                    Errors:{' '}
                    <strong className="text-[#DC2626]">{importPreview.invalidCount}</strong>
                  </span>
                  <Button
                    variant="accent"
                    size="sm"
                    disabled={
                      importPreview.invalidCount > 0 ||
                      importPreview.validCount === 0 ||
                      confirmImportMutation.isPending
                    }
                    onClick={() => confirmImportMutation.mutate()}
                  >
                    {confirmImportMutation.isPending
                      ? 'Importing...'
                      : `Confirm Import (${importPreview.validCount} Rows)`}
                  </Button>
                </div>

                <div className="max-h-80 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800">
                      <tr>
                        <th className="px-3 py-2">Row</th>
                        <th className="px-3 py-2">Univ</th>
                        <th className="px-3 py-2">Full Name</th>
                        <th className="px-3 py-2">Type</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Validation Messages</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {importPreview.rows.map((r) => (
                        <tr key={r.rowNumber}>
                          <td className="px-3 py-2">{r.rowNumber}</td>
                          <td className="px-3 py-2 font-mono">{r.universityCode}</td>
                          <td className="px-3 py-2">{r.fullName}</td>
                          <td className="px-3 py-2">{r.participantType}</td>
                          <td className="px-3 py-2">
                            <StatusBadge status={r.valid ? 'VERIFIED' : 'REJECTED'} />
                          </td>
                          <td className="px-3 py-2 text-[#DC2626]">
                            {r.errors.length > 0 ? r.errors.join('; ') : 'Ready'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
