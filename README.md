# Helixis Mock API

Mock backend API for testing the **Helixis onboarding web app** ↔ **Helixis sidebar Chrome extension** data flow. Simulates the real backend that sits between Supabase and the client apps.

## Architecture

```
┌─────────────────────┐       ┌──────────────────┐       ┌─────────────────────┐
│  Onboarding Web App │──────▶│  Backend API      │◀──────│  Sidebar Extension  │
│  (saves keys, prefs)│       │  (Supabase Edge   │       │  (reads keys, prefs,│
│                     │       │   Functions / API) │       │   checks health)    │
└─────────────────────┘       └────────┬───────────┘       └─────────────────────┘
                                       │
                                       ▼
                              ┌──────────────────┐
                              │    Supabase       │
                              │  (auth, DB, keys) │
                              └──────────────────┘
```

This mock replaces the **Backend API** box during development, so both the onboarding app and sidebar can be tested without a live Supabase instance.

## Supported Integrations

- **Google API** — Maps, Places, Gmail, Calendar (quota tracking, multi-API key support)
- **AppFolio** — Property management (property sync, lease data)
- **Buildium** — Property management (unit management, lease sync)
- **OpenAI** — GPT & Embeddings

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/auth/login` | Login, get JWT token |
| POST | `/api/auth/verify-token` | Verify a token |
| POST | `/api/auth/logout` | Logout |
| POST | `/api/keys` | Save a new API key (onboarding) |
| GET | `/api/keys?userId=...` | List all keys for user (sidebar) |
| GET | `/api/keys/:id` | Single key detail |
| DELETE | `/api/keys/:id` | Revoke a key |
| POST | `/api/keys/:id/validate` | Test if a key still works |
| GET | `/api/users/:userId/onboarding-status` | Onboarding progress |
| PUT | `/api/users/:userId/onboarding-status` | Update onboarding step |
| GET | `/api/users/:userId/config` | User preferences/config |
| PUT | `/api/users/:userId/config` | Update preferences |
| GET | `/api/integrations/:userId` | Integration health statuses |
| POST | `/api/integrations/:userId/refresh` | Re-check all integrations |

## Quick Start

### Prerequisites

- Node.js 18+
- `@mockoon/cli` (installed automatically by the start script)

### Run Everything

```bash
chmod +x start-mock.sh
./start-mock.sh
```

This will:
1. Start the Mockoon mock server on port 3001
2. Wait for it to be ready
3. Run the full test suite
4. Stop the server

### Run Server Only (keep running)

```bash
mockoon-cli start --data ./helixis-mock-api.json --port 3001
```

### Run Tests Against Running Server

```bash
node test-helixis-api.js
```

Or with a custom base URL:

```bash
API_BASE_URL=http://localhost:4000 node test-helixis-api.js
```

## Pointing Your Apps to the Mock

### Sidebar Chrome Extension

Set the API base URL in your extension config or environment:

```javascript
// In your sidebar's api client / config
const API_BASE_URL = process.env.NODE_ENV === 'development'
  ? 'http://localhost:3001'
  : 'https://api.helixis.com';
```

### Onboarding Web App

```javascript
// .env.local or equivalent
NEXT_PUBLIC_API_URL=http://localhost:3001
// or
VITE_API_URL=http://localhost:3001
```

## Adding New Endpoints

1. Open `helixis-mock-api.json`
2. Add a new route object to the `routes` array:
   ```json
   {
     "uuid": "my-new-route",
     "type": "http",
     "documentation": "Description",
     "method": "get",
     "endpoint": "api/my/new/endpoint",
     "responses": [
       {
         "uuid": "my-new-route-success",
         "body": "{ \"key\": \"value\" }",
         "statusCode": 200,
         "label": "Success",
         "headers": [{ "key": "Content-Type", "value": "application/json" }],
         "bodyType": "INLINE",
         "filePath": "",
         "databucketID": "",
         "sendFileAsBody": false,
         "rules": [],
         "rulesOperator": "OR",
         "disableTemplating": false,
         "fallbackTo404": false,
         "default": true,
         "crudKey": "id",
         "callbacks": []
       }
     ],
     "responseMode": null
   }
   ```
3. Add the route reference to `rootChildren`:
   ```json
   { "type": "route", "uuid": "my-new-route" }
   ```
4. Restart the mock server

You can also use the [Mockoon desktop app](https://mockoon.com/) to edit the JSON visually.

## Replacing the Mock with Real Backend

When you're ready to move to production:

1. **Supabase Edge Functions** — Replace each mock endpoint with a Supabase Edge Function that reads/writes to your Supabase database. The API contract (request/response shapes) stays the same.

2. **Buildium upgrade path** — The mock includes Buildium endpoints that return connected status. When integrating the real Buildium API:
   - Use their REST API v2 for property/unit/lease data
   - Store API credentials via the `/api/keys` pattern
   - The `/api/integrations/:userId` endpoint health check should call Buildium's API to verify connectivity

3. **Google API integration** — The mock simulates multi-API support (Maps, Places, Gmail, Calendar). For production:
   - Use Google Cloud service account or OAuth2 tokens
   - Store project credentials via `/api/keys`
   - Implement quota monitoring via Google Cloud's Quotas API
   - The `googleConfig` in user config maps to real Google Cloud project settings

4. **AppFolio integration** — The mock returns property sync data. For production:
   - Use AppFolio's API for property, tenant, and lease data
   - Implement webhook receivers for real-time sync
   - The `appfolioConfig` in user config controls sync frequency

5. **Key validation** — The `POST /api/keys/:id/validate` endpoint should actually call each service's API to verify the key works.

6. **Auth** — Replace mock JWT with Supabase Auth or your own auth provider.

The test script (`test-helixis-api.js`) works against both the mock and real backend — use it as a smoke test after migration.
