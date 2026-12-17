import { v4 as uuidv4 } from 'uuid';
import {
  UNIVERSITY_REGISTRATION_STATUSES,
  normalizeUniversityName,
  type UniversityRecord,
} from '@aiu-pms/shared';
import { getPrimaryDataStore } from '../backend/src/repositories/factory.js';

export interface OfficialUniversitySeed {
  code: string;
  fullName: string;
  shortName: string;
  state: string;
  city: string;
}

export const OFFICIAL_UNIVERSITIES: OfficialUniversitySeed[] = [
  { code: 'AMU', fullName: 'Aligarh Muslim University', shortName: 'AMU Aligarh', state: 'Uttar Pradesh', city: 'Aligarh' },
  { code: 'AUS', fullName: 'Assam University', shortName: 'Assam Univ', state: 'Assam', city: 'Silchar' },
  { code: 'BBAU', fullName: 'Babasaheb Bhimrao Ambedkar University', shortName: 'BBAU Lucknow', state: 'Uttar Pradesh', city: 'Lucknow' },
  { code: 'BHU', fullName: 'Banaras Hindu University', shortName: 'BHU Varanasi', state: 'Uttar Pradesh', city: 'Varanasi' },
  { code: 'CAU', fullName: 'Central Agricultural University', shortName: 'CAU Imphal', state: 'Manipur', city: 'Imphal' },
  { code: 'CSU', fullName: 'Central Sanskrit University', shortName: 'CSU Delhi', state: 'Delhi', city: 'New Delhi' },
  { code: 'CTUAP', fullName: 'Central Tribal University of Andhra Pradesh', shortName: 'CTUAP', state: 'Andhra Pradesh', city: 'Vizianagaram' },
  { code: 'CUAP', fullName: 'Central University of Andhra Pradesh', shortName: 'CUAP', state: 'Andhra Pradesh', city: 'Anantapur' },
  { code: 'CUG', fullName: 'Central University of Gujarat', shortName: 'CU Gujarat', state: 'Gujarat', city: 'Gandhinagar' },
  { code: 'CUH', fullName: 'Central University of Haryana', shortName: 'CU Haryana', state: 'Haryana', city: 'Mahendragarh' },
  { code: 'CUHP', fullName: 'Central University of Himachal Pradesh', shortName: 'CUHP', state: 'Himachal Pradesh', city: 'Dharamshala' },
  { code: 'CUJ', fullName: 'Central University of Jammu', shortName: 'CU Jammu', state: 'Jammu & Kashmir', city: 'Jammu' },
  { code: 'CUJH', fullName: 'Central University of Jharkhand', shortName: 'CU Jharkhand', state: 'Jharkhand', city: 'Ranchi' },
  { code: 'CUK', fullName: 'Central University of Karnataka', shortName: 'CU Karnataka', state: 'Karnataka', city: 'Kalaburagi' },
  { code: 'CUKAS', fullName: 'Central University of Kashmir', shortName: 'CU Kashmir', state: 'Jammu & Kashmir', city: 'Ganderbal' },
  { code: 'CUKER', fullName: 'Central University of Kerala', shortName: 'CU Kerala', state: 'Kerala', city: 'Kasaragod' },
  { code: 'CUO', fullName: 'Central University of Odisha', shortName: 'CU Odisha', state: 'Odisha', city: 'Koraput' },
  { code: 'CUP', fullName: 'Central University of Punjab', shortName: 'CU Punjab', state: 'Punjab', city: 'Bathinda' },
  { code: 'CURAJ', fullName: 'Central University of Rajasthan', shortName: 'CU Rajasthan', state: 'Rajasthan', city: 'Ajmer' },
  { code: 'CUSB', fullName: 'Central University of South Bihar', shortName: 'CUSB Gaya', state: 'Bihar', city: 'Gaya' },
  { code: 'CUTN', fullName: 'Central University of Tamil Nadu', shortName: 'CU Tamil Nadu', state: 'Tamil Nadu', city: 'Thiruvarur' },
  { code: 'DHSGU', fullName: 'Dr. Harisingh Gour Vishwavidyalaya', shortName: 'DHSGU Sagar', state: 'Madhya Pradesh', city: 'Sagar' },
  { code: 'RPCAU', fullName: 'Dr. Rajendra Prasad Central Agricultural University', shortName: 'RPCAU', state: 'Bihar', city: 'Samastipur' },
  { code: 'EFLU', fullName: 'English and Foreign Languages University', shortName: 'EFLU Hyderabad', state: 'Telangana', city: 'Hyderabad' },
  { code: 'GSV', fullName: 'Gati Shakti Vishwavidyalaya', shortName: 'GSV Vadodara', state: 'Gujarat', city: 'Vadodara' },
  { code: 'GGV', fullName: 'Guru Ghasidas Vishwavidyalaya', shortName: 'GGV Bilaspur', state: 'Chhattisgarh', city: 'Bilaspur' },
  { code: 'HNBGU', fullName: 'Hemvati Nandan Bahuguna Garhwal University', shortName: 'HNBGU', state: 'Uttarakhand', city: 'Srinagar' },
  { code: 'IMU', fullName: 'Indian Maritime University', shortName: 'IMU Chennai', state: 'Tamil Nadu', city: 'Chennai' },
  { code: 'IGNOU', fullName: 'Indira Gandhi National Open University', shortName: 'IGNOU', state: 'Delhi', city: 'New Delhi' },
  { code: 'IGNTU', fullName: 'Indira Gandhi National Tribal University', shortName: 'IGNTU', state: 'Madhya Pradesh', city: 'Amarkantak' },
  { code: 'JMI', fullName: 'Jamia Millia Islamia', shortName: 'JMI Delhi', state: 'Delhi', city: 'New Delhi' },
  { code: 'JNU', fullName: 'Jawaharlal Nehru University', shortName: 'JNU Delhi', state: 'Delhi', city: 'New Delhi' },
  { code: 'MGAHV', fullName: 'Mahatma Gandhi Antarrashtriya Hindi Vishwavidyalaya', shortName: 'MGAHV Wardha', state: 'Maharashtra', city: 'Wardha' },
  { code: 'MGCU', fullName: 'Mahatma Gandhi Central University', shortName: 'MGCU Motihari', state: 'Bihar', city: 'Motihari' },
  { code: 'MU', fullName: 'Manipur University', shortName: 'Manipur Univ', state: 'Manipur', city: 'Imphal' },
  { code: 'MANUU', fullName: 'Maulana Azad National Urdu University', shortName: 'MANUU', state: 'Telangana', city: 'Hyderabad' },
  { code: 'MZU', fullName: 'Mizoram University', shortName: 'Mizoram Univ', state: 'Mizoram', city: 'Aizawl' },
  { code: 'NU', fullName: 'Nagaland University', shortName: 'Nagaland Univ', state: 'Nagaland', city: 'Lumami' },
  { code: 'NALANDA', fullName: 'Nalanda University', shortName: 'Nalanda Univ', state: 'Bihar', city: 'Rajgir' },
  { code: 'NSU', fullName: 'National Sanskrit University', shortName: 'NSU Tirupati', state: 'Andhra Pradesh', city: 'Tirupati' },
  { code: 'NSPORTSU', fullName: 'National Sports University', shortName: 'NSU Imphal', state: 'Manipur', city: 'Imphal' },
  { code: 'NEHU', fullName: 'North-Eastern Hill University', shortName: 'NEHU Shillong', state: 'Meghalaya', city: 'Shillong' },
  { code: 'PU', fullName: 'Pondicherry University', shortName: 'Pondicherry Univ', state: 'Puducherry', city: 'Puducherry' },
  { code: 'RGNAU', fullName: 'Rajiv Gandhi National Aviation University', shortName: 'RGNAU', state: 'Uttar Pradesh', city: 'Amethi' },
  { code: 'RGU', fullName: 'Rajiv Gandhi University', shortName: 'RGU Itanagar', state: 'Arunachal Pradesh', city: 'Itanagar' },
  { code: 'RLBCAU', fullName: 'Rani Lakshmi Bai Central Agricultural University', shortName: 'RLBCAU', state: 'Uttar Pradesh', city: 'Jhansi' },
  { code: 'SSCTU', fullName: 'Sammakka Sarakka Central Tribal University', shortName: 'SSCTU', state: 'Telangana', city: 'Mulugu' },
  { code: 'SLBSNSU', fullName: 'Shri Lal Bahadur Shastri National Sanskrit University', shortName: 'SLBSNSU', state: 'Delhi', city: 'New Delhi' },
  { code: 'SU', fullName: 'Sikkim University', shortName: 'Sikkim Univ', state: 'Sikkim', city: 'Gangtok' },
  { code: 'SCU', fullName: 'Sindhu Central University', shortName: 'Sindhu CU', state: 'Ladakh', city: 'Leh' },
  { code: 'SAU', fullName: 'South Asian University', shortName: 'SAU Delhi', state: 'Delhi', city: 'New Delhi' },
  { code: 'TEZU', fullName: 'Tezpur University', shortName: 'Tezpur Univ', state: 'Assam', city: 'Tezpur' },
  { code: 'TU', fullName: 'Tripura University', shortName: 'Tripura Univ', state: 'Tripura', city: 'Agartala' },
  { code: 'UOALLD', fullName: 'University of Allahabad', shortName: 'Allahabad Univ', state: 'Uttar Pradesh', city: 'Prayagraj' },
  { code: 'DU', fullName: 'University of Delhi', shortName: 'Delhi Univ', state: 'Delhi', city: 'New Delhi' },
  { code: 'UOH', fullName: 'University of Hyderabad', shortName: 'UoH Hyderabad', state: 'Telangana', city: 'Hyderabad' },
  { code: 'VISVA', fullName: 'Visva-Bharati', shortName: 'Visva-Bharati', state: 'West Bengal', city: 'Santiniketan' },
  { code: 'OTHER', fullName: 'Other', shortName: 'Other', state: 'Other', city: 'Other' },
];

export async function seedOfficialUniversities(): Promise<UniversityRecord[]> {
  const store = getPrimaryDataStore();
  const now = new Date().toISOString();
  const results: UniversityRecord[] = [];

  await store.runTransaction(async (repos) => {
    for (const u of OFFICIAL_UNIVERSITIES) {
      const norm = normalizeUniversityName(u.fullName);
      const byCode = await repos.universities.findByCode(u.code);
      const byName = await repos.universities.findByNormalizedName(norm);
      const existing = byCode ?? byName;

      if (existing) {
        results.push(existing);
        continue;
      }

      const created = await repos.universities.create({
        id: uuidv4(),
        code: u.code,
        fullName: u.fullName,
        normalizedName: norm,
        shortName: u.shortName,
        state: u.state,
        city: u.city,
        officialEmail: `${u.code.toLowerCase()}@university.edu`,
        contactNumber: '+91-0000000000',
        teamManagerName: 'Team Manager',
        teamManagerContact: '+91-0000000000',
        expectedParticipants: 0,
        registrationStatus: UNIVERSITY_REGISTRATION_STATUSES.PENDING,
        isActive: true,
        remarks: u.code === 'OTHER' ? 'Other / Non-listed University' : null,
        version: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      });
      results.push(created);
    }
  });

  return results;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seedOfficialUniversities()
    .then((list) => {
      console.log(`Ensured ${list.length} universities (including Other).`);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Failed to seed universities:', err);
      process.exit(1);
    });
}
