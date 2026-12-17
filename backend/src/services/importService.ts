import ExcelJS from 'exceljs';
import {
  ARCHERY_CATEGORIES,
  GENDERS,
  PARTICIPANT_TYPES,
  ROLES,
  createParticipantSchema,
  type ArcheryCategoryCode,
  type AuthUser,
  type Gender,
  type ParticipantRecord,
  type ParticipantType,
} from '@aiu-pms/shared';
import type { IDataStore, IRepositories } from '../repositories/interfaces.js';
import { BadRequestError } from '../utils/errors.js';
import { registerParticipantTx } from './participantService.js';

export interface ParsedImportRow {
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

export async function generateImportTemplateWorkbook(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet('Participants');
  const headers = [
    'universityCode',
    'fullName',
    'gender',
    'contactNumber',
    'emergencyContactNumber',
    'email',
    'participantType',
    'categories',
    'remarks',
  ];
  const headerRow = sheet.addRow(headers);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F172A' },
  };
  sheet.addRow([
    'TEZU',
    'Aarav Sharma',
    'MALE',
    '+91-9876543210',
    '+91-9876543211',
    'aarav@example.edu',
    'ATHLETE',
    'RECURVE,COMPOUND',
    'Sample athlete row',
  ]);
  sheet.addRow([
    'TEZU',
    'Meera Devi',
    'FEMALE',
    '+91-9876543220',
    '+91-9876543221',
    '',
    'COACH',
    '',
    'Sample coach row (no categories)',
  ]);

  const instructions = wb.addWorksheet('Instructions');
  instructions.addRow(['AIU-PMS Bulk Participant Import Instructions']);
  instructions.addRow(['universityCode', 'Required for Admin. Automatically overridden to assigned university for Supervisors.']);
  instructions.addRow(['fullName', 'Required. Minimum 2 characters.']);
  instructions.addRow(['gender', `Required. One of: ${Object.values(GENDERS).join(', ')}`]);
  instructions.addRow(['contactNumber', 'Required. Phone number string (7-19 chars).']);
  instructions.addRow(['emergencyContactNumber', 'Required. Phone number string (7-19 chars).']);
  instructions.addRow(['email', 'Optional valid email address.']);
  instructions.addRow(['participantType', `Required. One of: ${Object.values(PARTICIPANT_TYPES).join(', ')}`]);
  instructions.addRow(['categories', `Required for ATHLETE (comma-separated: ${Object.values(ARCHERY_CATEGORIES).join(', ')}). Must be empty for non-athletes.`]);
  instructions.addRow(['remarks', 'Optional remarks up to 500 characters.']);

  sheet.columns.forEach((c) => {
    c.width = 22;
  });
  instructions.columns.forEach((c) => {
    c.width = 45;
  });

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function normalizeImportHeader(header: string): string {
  const key = header.toLowerCase().replace(/[^a-z0-9]/g, '');
  const map: Record<string, string> = {
    universitycode: 'universityCode',
    univcode: 'universityCode',
    university: 'universityCode',
    fullname: 'fullName',
    name: 'fullName',
    participantname: 'fullName',
    gender: 'gender',
    sex: 'gender',
    contactnumber: 'contactNumber',
    contact: 'contactNumber',
    phone: 'contactNumber',
    mobile: 'contactNumber',
    emergencycontactnumber: 'emergencyContactNumber',
    emergencycontact: 'emergencyContactNumber',
    emergencyphone: 'emergencyContactNumber',
    email: 'email',
    emailaddress: 'email',
    participanttype: 'participantType',
    role: 'participantType',
    type: 'participantType',
    categories: 'categories',
    category: 'categories',
    archerycategory: 'categories',
    archerycategories: 'categories',
    remarks: 'remarks',
  };
  return map[key] ?? header.trim();
}

function extractExcelCellText(cell: ExcelJS.Cell): string {
  const val = cell.value;
  if (val === null || val === undefined) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return String(val).trim();
  }
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'object') {
    if ('text' in val && typeof val.text === 'string') return val.text.trim();
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((r: { text?: string }) => r.text ?? '').join('').trim();
    }
    if ('result' in val && val.result !== undefined) return String(val.result).trim();
  }
  return (cell.text ?? '').trim();
}

export async function parseAndValidateImportFile(
  repos: IRepositories,
  fileBuffer: Buffer,
  filename: string,
  actor: AuthUser
): Promise<{
  totalRows: number;
  validCount: number;
  invalidCount: number;
  rows: ParsedImportRow[];
}> {
  const rawRows: Array<{ rowNumber: number; fields: Record<string, string> }> = [];
  const lowerName = filename.toLowerCase();

  if (lowerName.endsWith('.csv')) {
    const text = fileBuffer.toString('utf8').replace(/\r\n/g, '\n');
    const lines = text.split('\n').filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      throw new BadRequestError('CSV file must include a header row and at least one data row');
    }
    const headers = parseCsvLine(lines[0]!).map(normalizeImportHeader);
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]!);
      const fields: Record<string, string> = {};
      headers.forEach((h, idx) => {
        fields[h] = cols[idx] ?? '';
      });
      rawRows.push({ rowNumber: i + 1, fields });
    }
  } else {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(fileBuffer as unknown as ArrayBuffer);
    const sheet = wb.worksheets[0];
    if (!sheet || sheet.rowCount < 2) {
      throw new BadRequestError('Excel file must contain a header row and at least one data row');
    }
    const headerRow = sheet.getRow(1);
    const headers: string[] = [];
    headerRow.eachCell((cell, colNumber) => {
      headers[colNumber] = normalizeImportHeader(extractExcelCellText(cell));
    });
    for (let r = 2; r <= sheet.rowCount; r++) {
      const row = sheet.getRow(r);
      const fields: Record<string, string> = {};
      let hasAnyValue = false;
      headers.forEach((h, colIdx) => {
        if (!h) return;
        const val = extractExcelCellText(row.getCell(colIdx));
        if (val) hasAnyValue = true;
        fields[h] = val;
      });
      if (hasAnyValue) rawRows.push({ rowNumber: r, fields });
    }
  }

  const allUniversities = await repos.universities.list({ activeOnly: false });
  const univByCode = new Map(allUniversities.map((u) => [u.code.toUpperCase(), u]));
  const univById = new Map(allUniversities.map((u) => [u.id, u]));

  const validatedRows: ParsedImportRow[] = [];
  const seenKeys = new Set<string>();

  for (const rawEntry of rawRows) {
    const raw = rawEntry.fields;
    const errors: string[] = [];
    const univCode = (raw.universityCode ?? '').trim().toUpperCase();
    const fullName = (raw.fullName ?? '').trim();
    const gender = (raw.gender ?? '').trim().toUpperCase();
    const contactNumber = (raw.contactNumber ?? '').trim();
    const emergencyContactNumber = (raw.emergencyContactNumber ?? '').trim();
    const email = (raw.email ?? '').trim();
    const participantType = (raw.participantType ?? '').trim().toUpperCase();
    const categoriesRaw = (raw.categories ?? '').trim();
    const categories = categoriesRaw
      ? categoriesRaw
          .split(/[,;|]/)
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      : [];
    const remarks = (raw.remarks ?? '').trim();

    let resolvedUnivId: string | undefined;
    if (actor.role === ROLES.SUPERVISOR) {
      const assigned = actor.universityId ? univById.get(actor.universityId) : undefined;
      if (!assigned) {
        errors.push('Supervisor is not assigned to an active university');
      } else if (univCode && univCode !== assigned.code.toUpperCase()) {
        errors.push(
          `Unauthorized universityCode "${univCode}" for supervisor (expected ${assigned.code})`
        );
      } else {
        resolvedUnivId = assigned.id;
      }
    } else {
      const u = univByCode.get(univCode);
      if (!u) {
        errors.push(`Unknown universityCode "${univCode}"`);
      } else if (!u.isActive) {
        errors.push(`University "${u.fullName}" is inactive`);
      } else {
        resolvedUnivId = u.id;
      }
    }

    const parsed = createParticipantSchema.safeParse({
      universityId: resolvedUnivId,
      fullName,
      gender: gender as Gender,
      contactNumber,
      emergencyContactNumber,
      email: email || null,
      participantType: participantType as ParticipantType,
      categories: categories as ArcheryCategoryCode[],
      remarks: remarks || null,
    });

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push(`${issue.path.join('.') || 'row'}: ${issue.message}`);
      }
    }

    let isDuplicate = false;
    if (resolvedUnivId && fullName && contactNumber) {
      const key = `${resolvedUnivId}:${fullName.toLowerCase()}:${contactNumber}`;
      if (seenKeys.has(key)) {
        isDuplicate = true;
        errors.push('Duplicate participant within uploaded file');
      } else {
        seenKeys.add(key);
        const existing = await repos.participants.findPotentialDuplicate({
          universityId: resolvedUnivId,
          fullName,
          contactNumber,
        });
        if (existing) {
          isDuplicate = true;
          errors.push(`Already exists in database (${existing.participantCode})`);
        }
      }
    }

    validatedRows.push({
      rowNumber: rawEntry.rowNumber,
      universityCode: univCode,
      fullName,
      gender,
      contactNumber,
      emergencyContactNumber,
      email,
      participantType,
      categories,
      remarks,
      valid: errors.length === 0,
      errors,
      resolvedUniversityId: resolvedUnivId,
      isDuplicate,
    });
  }

  const validCount = validatedRows.filter((r) => r.valid).length;
  return {
    totalRows: validatedRows.length,
    validCount,
    invalidCount: validatedRows.length - validCount,
    rows: validatedRows,
  };
}

export async function commitImportRows(
  store: IDataStore,
  rows: ParsedImportRow[],
  actor: AuthUser
): Promise<{ importedCount: number; failedRows: Array<{ rowNumber: number; errors: string[] }>; participants: ParticipantRecord[] }> {
  const invalid = rows.filter((r) => !r.valid || !r.resolvedUniversityId);
  if (invalid.length > 0) {
    throw new BadRequestError(
      `Import rejected: ${invalid.length} invalid row(s) found. Fix all errors before confirming.`,
      'INVALID_IMPORT_ROWS',
      invalid.map((r) => ({ rowNumber: r.rowNumber, errors: r.errors }))
    );
  }

  const created = await store.runTransaction(async (repos) => {
    const list: ParticipantRecord[] = [];
    for (const row of rows) {
      const effectiveUnivId =
        actor.role === ROLES.SUPERVISOR ? actor.universityId! : row.resolvedUniversityId!;
      const revalidated = createParticipantSchema.safeParse({
        universityId: effectiveUnivId,
        fullName: row.fullName,
        gender: row.gender as Gender,
        contactNumber: row.contactNumber,
        emergencyContactNumber: row.emergencyContactNumber,
        email: row.email || null,
        participantType: row.participantType as ParticipantType,
        categories: row.categories as ArcheryCategoryCode[],
        remarks: row.remarks || null,
      });
      if (!revalidated.success) {
        throw new BadRequestError(
          `Row ${row.rowNumber}: ${revalidated.error.errors[0]?.message ?? 'Invalid import data'}`
        );
      }
      const p = await registerParticipantTx(
        repos,
        {
          ...revalidated.data,
          universityId: effectiveUnivId,
        },
        actor
      );
      list.push(p);
    }
    return list;
  });

  return {
    importedCount: created.length,
    failedRows: [],
    participants: created,
  };
}
