import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, FileBarChart2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  ARCHERY_CATEGORIES,
  GENDERS,
  PARTICIPANT_TYPES,
  STAY_STATUSES,
  type HostelRecord,
  type UniversityRecord,
} from '@aiu-pms/shared';
import { Button, Card, CardHeader, Label, Select } from '@/components/ui/primitives';
import { apiDownloadBlob, apiRequest } from '@/services/apiClient';

const REPORT_OPTIONS = [
  { value: 'complete_participants', label: 'Complete Participant Report' },
  { value: 'university_wise', label: 'University-wise Participant Report' },
  { value: 'gender_wise', label: 'Gender-wise Participant Report' },
  { value: 'category_wise', label: 'Archery Category-wise Report' },
  { value: 'hostel_wise', label: 'Hostel-wise Participant Report' },
  { value: 'room_wise', label: 'Room-wise Participant Report' },
  { value: 'check_in', label: 'Check-in Report' },
  { value: 'check_out', label: 'Check-out Report' },
  { value: 'pending_arrivals', label: 'Pending Arrivals Report' },
  { value: 'material_issue', label: 'Material Issue Report' },
  { value: 'material_return', label: 'Material Return Report' },
  { value: 'missing_damaged_material', label: 'Missing / Damaged Material Report' },
  { value: 'pending_material_return', label: 'Pending Material Return Report' },
  { value: 'hostel_occupancy', label: 'Hostel Occupancy Report' },
];

export function ReportsPage(): JSX.Element {
  const [reportType, setReportType] = useState('complete_participants');
  const [universityId, setUniversityId] = useState('');
  const [gender, setGender] = useState('');
  const [participantType, setParticipantType] = useState('');
  const [category, setCategory] = useState('');
  const [hostelId, setHostelId] = useState('');
  const [stayStatus, setStayStatus] = useState('');
  const [downloading, setDownloading] = useState<string | null>(null);

  const { data: universities = [] } = useQuery({
    queryKey: ['universities'],
    queryFn: () => apiRequest<UniversityRecord[]>('/universities'),
  });

  const { data: hostels = [] } = useQuery({
    queryKey: ['hostels'],
    queryFn: () => apiRequest<HostelRecord[]>('/hostels'),
  });

  const handleDownload = async (format: 'xlsx' | 'csv' | 'pdf') => {
    setDownloading(format);
    try {
      const p = new URLSearchParams({ reportType, format });
      if (universityId) p.set('universityId', universityId);
      if (gender) p.set('gender', gender);
      if (participantType) p.set('participantType', participantType);
      if (category) p.set('category', category);
      if (hostelId) p.set('hostelId', hostelId);
      if (stayStatus) p.set('stayStatus', stayStatus);

      const { blob, filename } = await apiDownloadBlob(`/reports/download?${p.toString()}`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Downloaded ${filename}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Report generation failed');
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-slate-900 dark:text-white">
          Reports & Official Exports
        </h1>
        <p className="text-xs text-slate-500">
          Generate official Tezpur University formatted reports in Excel, CSV (formula-safe), and PDF
        </p>
      </div>

      <Card>
        <CardHeader
          title="Configure Report & Filters"
          description="All exports pull live data directly from the active database."
          action={<FileBarChart2 className="h-5 w-5 text-[#F97316]" />}
        />
        <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label required>Report Type</Label>
            <Select value={reportType} onChange={(e) => setReportType(e.target.value)}>
              {REPORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label>Filter by University</Label>
            <Select value={universityId} onChange={(e) => setUniversityId(e.target.value)}>
              <option value="">All Universities</option>
              {universities.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label>Filter by Hostel</Label>
            <Select value={hostelId} onChange={(e) => setHostelId(e.target.value)}>
              <option value="">All Hostels</option>
              {hostels.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label>Gender</Label>
            <Select value={gender} onChange={(e) => setGender(e.target.value)}>
              <option value="">All Genders</option>
              {Object.values(GENDERS).map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label>Participant Role</Label>
            <Select value={participantType} onChange={(e) => setParticipantType(e.target.value)}>
              <option value="">All Roles</option>
              {Object.values(PARTICIPANT_TYPES).map((pt) => (
                <option key={pt} value={pt}>
                  {pt}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label>Archery Category</Label>
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All Categories</option>
              {Object.values(ARCHERY_CATEGORIES).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label>Stay Status</Label>
            <Select value={stayStatus} onChange={(e) => setStayStatus(e.target.value)}>
              <option value="">All Stay Statuses</option>
              {Object.values(STAY_STATUSES).map((s) => (
                <option key={s} value={s}>
                  {s.replace(/_/g, ' ')}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 px-5 py-4 dark:border-slate-800">
          <Button
            variant="outline"
            disabled={downloading !== null}
            onClick={() => handleDownload('csv')}
          >
            <Download className="h-4 w-4" />
            {downloading === 'csv' ? 'Generating...' : 'Export CSV'}
          </Button>
          <Button
            variant="primary"
            disabled={downloading !== null}
            onClick={() => handleDownload('xlsx')}
          >
            <Download className="h-4 w-4" />
            {downloading === 'xlsx' ? 'Generating...' : 'Export Excel (.xlsx)'}
          </Button>
          <Button
            variant="accent"
            disabled={downloading !== null}
            onClick={() => handleDownload('pdf')}
          >
            <Download className="h-4 w-4" />
            {downloading === 'pdf' ? 'Generating...' : 'Export PDF'}
          </Button>
        </div>
      </Card>
    </div>
  );
}
