# AIU-PMS User Guide

## Administrator Workflow
1. **Login**: Open the portal and sign in with your provisioned Admin credentials.
2. **Setup Master Data**:
   - **Universities**: Add participating universities (or verify existing entries).
   - **Supervisors**: Create supervisor accounts assigned to each university.
   - **Hostels & Rooms**: Add hostels (manually or via Excel/CSV) and generate rooms/beds in bulk.
   - **Inventory**: Replenish stock for Mattress, Pillow, Pillow cover, Bedsheet, or add new material types.
3. **Operations**: Register/verify/edit participants, allocate or change rooms, manage check-in/check-out, review supervisor correction requests, and export Excel/CSV/PDF reports.
4. **Database Sync**: Monitor local SQLite & Cloud Firestore status, resolve version conflicts, and download consistent `.db` backups.

## University Supervisor Workflow
1. **Login**: Sign in with your assigned university supervisor account. All views and API responses are scoped strictly to your university.
2. **Register Participants**: Use the multi-section form (or Bulk Excel/CSV import) to register athletes (at least 1 archery category required), coaches, managers, and staff. Once submitted, records lock automatically.
3. **Check-in / Check-out & Materials**: Record arrivals, issue/return materials, and process check-outs (checkout requires returning issued materials unless an Admin approves an exception).
4. **Correction Requests**: If a submitted record needs a change, submit a Correction Request for Admin approval.
