export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'AIU-PMS REST API',
    version: '1.0.0',
    description:
      'All India Inter-University Archery Championship Participant Management System (Tezpur University). Internal Administrative REST API.',
  },
  servers: [{ url: '/api', description: 'API Base Path' }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT / Firebase ID Token',
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/health': { get: { summary: 'Health & adapter status', tags: ['System'] } },
    '/auth/login': { post: { summary: 'Local/offline credential login', tags: ['Auth'] } },
    '/auth/firebase-exchange': { post: { summary: 'Exchange Firebase ID token for session', tags: ['Auth'] } },
    '/auth/me': { get: { summary: 'Get authenticated user profile', tags: ['Auth'] } },
    '/auth/offline-token': { post: { summary: 'Issue time-limited offline session token', tags: ['Auth'] } },
    '/auth/logout': { post: { summary: 'Logout and clear session cookie', tags: ['Auth'] } },
    '/auth/password-reset-request': { post: { summary: 'Initiate password reset', tags: ['Auth'] } },
    '/universities': {
      get: { summary: 'List universities', tags: ['Universities'] },
      post: { summary: 'Create university (Admin)', tags: ['Universities'] },
    },
    '/universities/{id}': {
      get: { summary: 'Get university details', tags: ['Universities'] },
      patch: { summary: 'Update or deactivate university (Admin)', tags: ['Universities'] },
    },
    '/supervisors': {
      get: { summary: 'List supervisors (Admin)', tags: ['Supervisors'] },
      post: { summary: 'Create supervisor (Admin)', tags: ['Supervisors'] },
    },
    '/supervisors/{id}': {
      patch: { summary: 'Update or deactivate supervisor (Admin)', tags: ['Supervisors'] },
    },
    '/participants': {
      get: { summary: 'Paginated & filtered participants list', tags: ['Participants'] },
      post: { summary: 'Register participant', tags: ['Participants'] },
    },
    '/participants/{id}': {
      get: { summary: 'Get participant detail', tags: ['Participants'] },
      patch: { summary: 'Edit participant (Admin only)', tags: ['Participants'] },
      delete: { summary: 'Archive participant (Admin only)', tags: ['Participants'] },
    },
    '/participants/import/template': { get: { summary: 'Download bulk import template', tags: ['Participants'] } },
    '/participants/import/preview': { post: { summary: 'Preview & validate Excel/CSV import', tags: ['Participants'] } },
    '/participants/import/confirm': { post: { summary: 'Commit validated import rows', tags: ['Participants'] } },
    '/categories': { get: { summary: 'List archery categories', tags: ['Categories'] } },
    '/hostels': {
      get: { summary: 'List hostels', tags: ['Hostels'] },
      post: { summary: 'Create hostel (Admin)', tags: ['Hostels'] },
    },
    '/rooms': {
      get: { summary: 'List rooms', tags: ['Rooms'] },
      post: { summary: 'Create room (Admin)', tags: ['Rooms'] },
    },
    '/rooms/bulk': { post: { summary: 'Bulk generate rooms & beds (Admin)', tags: ['Rooms'] } },
    '/beds': { get: { summary: 'List beds by roomId', tags: ['Beds'] } },
    '/allocations': {
      get: { summary: 'List accommodation allocations', tags: ['Allocations'] },
      post: { summary: 'Allocate participant accommodation', tags: ['Allocations'] },
    },
    '/check-in': { post: { summary: 'Record participant check-in', tags: ['Stay'] } },
    '/check-out': { post: { summary: 'Record participant check-out', tags: ['Stay'] } },
    '/materials': {
      get: { summary: 'List materials & inventory summary', tags: ['Materials'] },
      post: { summary: 'Create material type (Admin)', tags: ['Materials'] },
    },
    '/material-transactions': {
      get: { summary: 'List material transaction ledger', tags: ['Materials'] },
      post: { summary: 'Record stock/issue/return/damage/missing transaction', tags: ['Materials'] },
    },
    '/corrections': {
      get: { summary: 'List correction requests', tags: ['Corrections'] },
      post: { summary: 'Submit correction request', tags: ['Corrections'] },
    },
    '/corrections/{id}/review': {
      post: { summary: 'Approve or reject correction request (Admin)', tags: ['Corrections'] },
    },
    '/dashboard/admin': { get: { summary: 'Admin dashboard statistics & charts', tags: ['Dashboard'] } },
    '/dashboard/supervisor': { get: { summary: 'Supervisor scoped statistics', tags: ['Dashboard'] } },
    '/reports/download': { get: { summary: 'Download XLSX/CSV/PDF report', tags: ['Reports'] } },
    '/audit-logs': { get: { summary: 'List append-only audit logs (Admin)', tags: ['Audit'] } },
    '/sync/status': { get: { summary: 'Get sync status & conflicts (Admin)', tags: ['Sync'] } },
    '/sync/run': { post: { summary: 'Trigger sync batch (Admin)', tags: ['Sync'] } },
    '/sync/conflicts/{id}/resolve': { post: { summary: 'Resolve sync conflict (Admin)', tags: ['Sync'] } },
    '/settings': {
      get: { summary: 'Get application settings', tags: ['Settings'] },
      patch: { summary: 'Update application settings (Admin)', tags: ['Settings'] },
    },
  },
};
