export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Office Boy Tracker — Self-Hosted Enterprise API & Direct Windows Agent Contract',
    version: '1.1.0',
    description:
      'Self-hosted REST & WSS specification for the Office Boy Tracker Admin Dashboard and C#/.NET Windows Desktop Tracking Agent. Zero Google or Firebase dependencies.',
  },
  servers: [
    {
      url: '/api',
      description: 'Self-Hosted HTTPS API Server',
    },
  ],
  components: {
    securitySchemes: {
      AdminBearerAuth: {
        type: 'http',
        scheme: 'bearer',
        description: 'Administrator session token obtained via POST /api/auth/login (username + password)',
      },
      WindowsDeviceIdHeader: {
        type: 'apiKey',
        in: 'header',
        name: 'X-Device-ID',
        description: 'Unique registered Windows computer ID (e.g. WIN-WS-101)',
      },
      WindowsDeviceSecretHeader: {
        type: 'apiKey',
        in: 'header',
        name: 'X-Device-Secret',
        description: 'Per-computer revocable secret credential (verified via scrypt hash)',
      },
    },
  },
  paths: {
    '/auth/login': {
      post: {
        tags: ['Admin Authentication'],
        summary: 'Authenticate administrator with username and password (scrypt verified)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['username', 'password'],
                properties: {
                  username: { type: 'string', example: 'admin' },
                  password: { type: 'string', example: 'Admin@123' },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Authenticated session token and administrator profile' },
          '401': { description: 'Invalid username or password' },
        },
      },
    },
    '/devices': {
      post: {
        tags: ['Windows Computer Enrollment'],
        summary: 'Register a Windows computer and generate unique device ID + revocable credentials',
        security: [{ AdminBearerAuth: [] }],
        responses: {
          '200': { description: 'Registered device and issued one-time enrollment token & device secret' },
        },
      },
    },
    '/devices/{id}/lifecycle': {
      post: {
        tags: ['Windows Computer Enrollment'],
        summary: 'Approve, Activate, Deactivate, Revoke, or Rotate credentials for a Windows computer',
        security: [{ AdminBearerAuth: [] }],
        responses: {
          '200': { description: 'Updated device lifecycle status' },
        },
      },
    },
    '/agent/enroll': {
      post: {
        tags: ['Direct Windows C#/.NET Agent Protocol'],
        summary: 'Enroll a Windows workstation using its Enrollment Token and receive revocable Device Secret',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['deviceCode', 'enrollmentToken', 'hostname', 'osVersion', 'agentVersion'],
                properties: {
                  deviceCode: { type: 'string', example: 'WIN-WS-101' },
                  enrollmentToken: { type: 'string' },
                  hostname: { type: 'string', example: 'WIN-AUDIT-PC01' },
                  osVersion: { type: 'string', example: 'Windows 11 Pro 23H2' },
                  agentVersion: { type: 'string', example: '1.0.0-win64' },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Enrolled computer and returned unique X-Device-Secret' },
          '401': { description: 'Invalid enrollment token or revoked device' },
        },
      },
    },
    '/agent/heartbeat': {
      post: {
        tags: ['Direct Windows C#/.NET Agent Protocol'],
        summary: 'Receive authenticated 30-second heartbeat, active window, and input metadata from Windows agent',
        security: [{ WindowsDeviceIdHeader: [], WindowsDeviceSecretHeader: [] }],
        responses: {
          '200': { description: 'Heartbeat ingested and broadcast to Admin Dashboard via WSS' },
          '401': { description: 'Unauthorized or revoked Windows device credentials' },
        },
      },
    },
    '/agent/screen-frame': {
      post: {
        tags: ['Direct Windows C#/.NET Agent Protocol'],
        summary: 'Receive encrypted live screen frame during an active, authorized monitoring session',
        security: [{ WindowsDeviceIdHeader: [], WindowsDeviceSecretHeader: [] }],
        responses: {
          '200': { description: 'Frame delivered to authorized admin monitoring session' },
          '403': { description: 'No active authorized monitoring session for this computer' },
        },
      },
    },
    '/database/backup': {
      get: {
        tags: ['Self-Hosted Data Ownership'],
        summary: 'Download full PostgreSQL .sql dump or .json relational snapshot',
        security: [{ AdminBearerAuth: [] }],
        responses: {
          '200': { description: 'Database backup file' },
        },
      },
    },
    '/database/restore': {
      post: {
        tags: ['Self-Hosted Data Ownership'],
        summary: 'Restore relational database snapshot under organization control',
        security: [{ AdminBearerAuth: [] }],
        responses: {
          '200': { description: 'Database restored and audited' },
        },
      },
    },
  },
};
