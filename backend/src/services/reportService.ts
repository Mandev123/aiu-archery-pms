import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import { autoTable, type HookData } from 'jspdf-autotable';
import {
  formatIstDateTime,
  sanitizeCsvCell,
  sanitizeSpreadsheetValue,
  type ParticipantRecord,
} from '@aiu-pms/shared';
import type { IRepositories } from '../repositories/interfaces.js';
import { BadRequestError } from '../utils/errors.js';

export const REPORT_TYPES = [
  'complete_participants',
  'university_wise',
  'gender_wise',
  'category_wise',
  'hostel_wise',
  'room_wise',
  'check_in',
  'check_out',
  'pending_arrivals',
  'material_issue',
  'material_return',
  'missing_damaged_material',
  'pending_material_return',
  'hostel_occupancy',
] as const;

export type ReportType = (typeof REPORT_TYPES)[number];
export type ExportFormat = 'xlsx' | 'csv' | 'pdf';

export interface ReportFilterOptions {
  reportType: ReportType;
  format: ExportFormat;
  universityId?: string;
  gender?: string;
  participantType?: string;
  category?: string;
  hostelId?: string;
  roomId?: string;
  stayStatus?: string;
  verificationStatus?: string;
}

const REPORT_TITLES: Record<ReportType, string> = {
  complete_participants: 'Complete Participant Directory Report',
  university_wise: 'University-wise Participant Report',
  gender_wise: 'Gender-wise Participant Report',
  category_wise: 'Archery Category-wise Participant Report',
  hostel_wise: 'Hostel-wise Participant Allocation Report',
  room_wise: 'Room-wise Participant Allocation Report',
  check_in: 'Participant Check-In Report',
  check_out: 'Participant Check-Out Report',
  pending_arrivals: 'Pending Arrivals Report',
  material_issue: 'Material Issue Transaction Report',
  material_return: 'Material Return Transaction Report',
  missing_damaged_material: 'Missing & Damaged Material Report',
  pending_material_return: 'Pending Material Return Report',
  hostel_occupancy: 'Hostel & Room Occupancy Summary Report',
};

interface TableData {
  title: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}

function participantRow(p: ParticipantRecord, idx: number): Array<string | number> {
  return [
    idx + 1,
    p.participantCode,
    p.fullName,
    p.universityName ?? '',
    p.gender,
    p.participantType,
    p.categories.join(', ') || '—',
    p.contactNumber,
    p.allocation?.hostelName ?? 'Unallocated',
    p.allocation?.roomNumber ?? '—',
    p.allocation?.bedNumber ?? '—',
    p.stay?.status ?? 'NOT_CHECKED_IN',
    formatIstDateTime(p.stay?.checkInAt),
    formatIstDateTime(p.stay?.checkOutAt),
    p.materialSummary?.overallStatus ?? 'NOT_ISSUED',
    p.verificationStatus,
  ];
}

async function buildReportTable(
  repos: IRepositories,
  opts: ReportFilterOptions
): Promise<TableData> {
  const title = REPORT_TITLES[opts.reportType];
  if (!title) throw new BadRequestError('Unsupported report type');

  if (opts.reportType === 'hostel_occupancy') {
    const [hostels, rooms] = await Promise.all([
      repos.hostels.list(true),
      repos.rooms.list(opts.hostelId, false),
    ]);
    const hMap = new Map(hostels.map((h) => [h.id, h.name]));
    return {
      title,
      headers: [
        'S.No',
        'Hostel',
        'Room No',
        'Floor',
        'Max Capacity',
        'Occupied',
        'Available',
        'Status',
      ],
      rows: rooms.map((r, i) => [
        i + 1,
        hMap.get(r.hostelId) ?? r.hostelName ?? '',
        r.roomNumber,
        r.floor ?? '—',
        r.maxCapacity,
        r.occupiedCapacity,
        Math.max(0, r.maxCapacity - r.occupiedCapacity),
        r.availabilityStatus,
      ]),
    };
  }

  if (
    opts.reportType === 'material_issue' ||
    opts.reportType === 'material_return' ||
    opts.reportType === 'missing_damaged_material'
  ) {
    const txRes = await repos.materialTransactions.list({
      page: 1,
      pageSize: 5000,
      universityId: opts.universityId,
    });
    const filtered = txRes.items.filter((t) => {
      if (opts.reportType === 'material_issue') return t.transactionType === 'ISSUE';
      if (opts.reportType === 'material_return') return t.transactionType === 'RETURN';
      return t.transactionType === 'DAMAGE' || t.transactionType === 'MISSING';
    });
    return {
      title,
      headers: [
        'S.No',
        'Participant Code',
        'Participant Name',
        'University',
        'Material',
        'Type',
        'Quantity',
        'Condition',
        'Date & Time (IST)',
        'Remarks',
      ],
      rows: filtered.map((t, i) => [
        i + 1,
        t.participantCode ?? '—',
        t.participantName ?? '—',
        t.universityName ?? '—',
        t.materialName ?? '',
        t.transactionType,
        t.quantity,
        t.condition,
        formatIstDateTime(t.transactionAt),
        t.remarks ?? '',
      ]),
    };
  }

  const pRes = await repos.participants.list({
    page: 1,
    pageSize: 10000,
    universityId: opts.universityId,
    gender: opts.gender,
    participantType: opts.participantType,
    category: opts.category as ParticipantRecord['categories'][number] | undefined,
    hostelId: opts.hostelId,
    roomId: opts.roomId,
    stayStatus: opts.stayStatus,
    verificationStatus: opts.verificationStatus,
  });

  let list = pRes.items;
  if (opts.reportType === 'check_in') {
    list = list.filter((p) => p.stay?.status === 'CHECKED_IN' || p.stay?.status === 'CHECKED_OUT');
  } else if (opts.reportType === 'check_out') {
    list = list.filter((p) => p.stay?.status === 'CHECKED_OUT');
  } else if (opts.reportType === 'pending_arrivals') {
    list = list.filter((p) => !p.stay || p.stay.status === 'NOT_CHECKED_IN');
  } else if (opts.reportType === 'pending_material_return') {
    list = list.filter((p) => (p.materialSummary?.totalPending ?? 0) > 0);
  } else if (opts.reportType === 'hostel_wise' || opts.reportType === 'room_wise') {
    list = list
      .filter((p) => Boolean(p.allocation))
      .sort((a, b) =>
        `${a.allocation?.hostelName}-${a.allocation?.roomNumber}`.localeCompare(
          `${b.allocation?.hostelName}-${b.allocation?.roomNumber}`
        )
      );
  } else if (opts.reportType === 'university_wise') {
    list = [...list].sort((a, b) => (a.universityName ?? '').localeCompare(b.universityName ?? ''));
  }

  return {
    title,
    headers: [
      'S.No',
      'Participant ID',
      'Full Name',
      'University',
      'Gender',
      'Role',
      'Categories',
      'Contact',
      'Hostel',
      'Room',
      'Bed',
      'Stay Status',
      'Check-In (IST)',
      'Check-Out (IST)',
      'Material Status',
      'Verification',
    ],
    rows: list.map(participantRow),
  };
}

export async function generateReportFile(
  repos: IRepositories,
  opts: ReportFilterOptions
): Promise<{ buffer: Buffer; mimeType: string; filename: string }> {
  const settings = await repos.settings.getAll();
  const table = await buildReportTable(repos, opts);
  const generatedAtIst = formatIstDateTime(new Date().toISOString());
  const appliedFilters =
    [
      opts.universityId ? `University: ${opts.universityId}` : null,
      opts.gender ? `Gender: ${opts.gender}` : null,
      opts.participantType ? `Type: ${opts.participantType}` : null,
      opts.category ? `Category: ${opts.category}` : null,
      opts.hostelId ? `Hostel: ${opts.hostelId}` : null,
      opts.stayStatus ? `Stay: ${opts.stayStatus}` : null,
    ]
      .filter(Boolean)
      .join(' | ') || 'None (All Records)';

  const safeSlug = opts.reportType.replace(/[^a-z0-9_]/gi, '_');
  const dateTag = new Date().toISOString().slice(0, 10);

  if (opts.format === 'csv') {
    const metaLines = [
      `${sanitizeCsvCell(settings.hostInstitution)}`,
      `${sanitizeCsvCell(settings.championshipName)}`,
      `${sanitizeCsvCell(table.title)}`,
      `Generated: ${sanitizeCsvCell(generatedAtIst)} | Total Records: ${table.rows.length} | Filters: ${sanitizeCsvCell(appliedFilters)}`,
      '',
      table.headers.map(sanitizeCsvCell).join(','),
      ...table.rows.map((r) => r.map(sanitizeCsvCell).join(',')),
    ];
    return {
      buffer: Buffer.from(metaLines.join('\r\n'), 'utf8'),
      mimeType: 'text/csv; charset=utf-8',
      filename: `aiu_pms_${safeSlug}_${dateTag}.csv`,
    };
  }

  if (opts.format === 'xlsx') {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'AIU-PMS Tezpur University';
    const sheet = workbook.addWorksheet('Report');

    sheet.addRow([sanitizeSpreadsheetValue(settings.hostInstitution)]);
    sheet.addRow([sanitizeSpreadsheetValue(settings.championshipName)]);
    sheet.addRow([sanitizeSpreadsheetValue(table.title)]);
    sheet.addRow([
      `Generated: ${generatedAtIst} | Total Records: ${table.rows.length} | Filters: ${appliedFilters}`,
    ]);
    sheet.addRow([]);

    sheet.getRow(1).font = { bold: true, size: 14 };
    sheet.getRow(2).font = { bold: true, size: 11 };
    sheet.getRow(3).font = { bold: true, size: 12 };

    const headerRow = sheet.addRow(table.headers);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F172A' },
    };

    for (const r of table.rows) {
      sheet.addRow(r.map((cell) => sanitizeSpreadsheetValue(cell)));
    }

    sheet.columns.forEach((col) => {
      col.width = 18;
    });

    const arrayBuf = await workbook.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(arrayBuf),
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: `aiu_pms_${safeSlug}_${dateTag}.xlsx`,
    };
  }

  // PDF export with jsPDF + autoTable + page numbers
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(settings.hostInstitution, 40, 36);
  doc.setFontSize(11);
  doc.text(settings.championshipName, 40, 52);
  doc.setFontSize(12);
  doc.text(table.title, 40, 70);
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Generated: ${generatedAtIst} IST  |  Total Records: ${table.rows.length}  |  Filters: ${appliedFilters}`,
    40,
    86
  );

  autoTable(doc, {
    startY: 98,
    head: [table.headers],
    body: table.rows.map((r) => r.map((v) => String(v ?? ''))),
    styles: { fontSize: 7.5, cellPadding: 3 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    didDrawPage: (data: HookData) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `AIU-PMS — Tezpur University  |  Page ${data.pageNumber} of ${pageCount}`,
        40,
        doc.internal.pageSize.getHeight() - 18
      );
    },
  });

  const pdfBytes = doc.output('arraybuffer');
  return {
    buffer: Buffer.from(pdfBytes),
    mimeType: 'application/pdf',
    filename: `aiu_pms_${safeSlug}_${dateTag}.pdf`,
  };
}
