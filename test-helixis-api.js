#!/usr/bin/env node

/**
 * Helixis Mock API — Integration Test Script
 * Tests the full onboarding → sidebar flow including Google, AppFolio, and Buildium integrations.
 */

const BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

let passed = 0;
let failed = 0;
const results = [];

function assert(name, condition, detail = '') {
  if (condition) {
    passed++;
    results.push({ name, status: 'PASS' });
  } else {
    failed++;
    results.push({ name, status: 'FAIL', detail });
  }
}

async function request(method, path, { body, token, expectStatus } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const opts = { method, headers };
  if (body) opts.body = JSON.stringify(body);

  const res = await fetch(`${BASE_URL}${path}`, opts);
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }

  if (expectStatus) {
    assert(
      `${method} ${path} → ${expectStatus}`,
      res.status === expectStatus,
      `Expected ${expectStatus}, got ${res.status}`
    );
  }

  return { status: res.status, data };
}

async function flow1_onboardingSavesKeys_sidebarReads() {
  console.log('\n--- Flow 1: Onboarding saves keys, sidebar reads them ---');

  // Login
  const login = await request('POST', '/api/auth/login', {
    body: { email: 'user@helixis.com', password: 'testpass123' },
    expectStatus: 200,
  });
  const token = login.data?.token;
  assert('Login returns token', !!token, 'No token in response');
  assert('Login returns userId', !!login.data?.userId);
  assert('Login returns expiresAt', !!login.data?.expiresAt);
  const userId = login.data?.userId;

  // Save a Google API key via onboarding
  const createKey = await request('POST', '/api/keys', {
    token,
    body: { userId, service: 'google', apiKey: 'AIzaSyFakeKey12345', label: 'Google Maps API' },
    expectStatus: 201,
  });
  assert('Create key returns id', !!createKey.data?.id);
  assert('Create key returns service', createKey.data?.service === 'google', `Got: ${createKey.data?.service}`);
  assert('Create key does NOT echo raw apiKey', !createKey.data?.apiKey, 'Raw key was echoed back!');

  // Save an AppFolio key
  const createAppfolioKey = await request('POST', '/api/keys', {
    token,
    body: { userId, service: 'appfolio', apiKey: 'af-live-key-xyz789', label: 'AppFolio Property Manager' },
    expectStatus: 201,
  });
  assert('AppFolio key created', !!createAppfolioKey.data?.id);

  // Save a Buildium key
  const createBuildiumKey = await request('POST', '/api/keys', {
    token,
    body: { userId, service: 'buildium', apiKey: 'bd-prod-key-abc456', label: 'Buildium PM' },
    expectStatus: 201,
  });
  assert('Buildium key created', !!createBuildiumKey.data?.id);

  // Sidebar fetches all keys
  const keys = await request('GET', `/api/keys?userId=${userId}`, {
    token,
    expectStatus: 200,
  });
  assert('Keys list is array', Array.isArray(keys.data), `Got: ${typeof keys.data}`);
  assert('Keys list has entries', keys.data?.length > 0);

  // Check that Google, AppFolio, and Buildium are present in keys list
  const services = keys.data?.map(k => k.service) || [];
  assert('Keys include google', services.includes('google'), `Services: ${services}`);
  assert('Keys include appfolio', services.includes('appfolio'), `Services: ${services}`);
  assert('Keys include buildium', services.includes('buildium'), `Services: ${services}`);

  // Check masked keys
  const googleKey = keys.data?.find(k => k.service === 'google');
  assert('Google key has maskedKey', !!googleKey?.maskedKey);
  assert('Masked key looks masked', googleKey?.maskedKey?.includes('****'), `Got: ${googleKey?.maskedKey}`);

  // Validate a key
  const keyId = createKey.data?.id || 'key-goog001';
  const validate = await request('POST', `/api/keys/${keyId}/validate`, {
    token,
    expectStatus: 200,
  });
  assert('Validate returns valid field', validate.data?.valid !== undefined);
  assert('Validate returns service', !!validate.data?.service);
  assert('Validate returns lastChecked', !!validate.data?.lastChecked);

  // Get single key detail
  await request('GET', `/api/keys/${keyId}`, {
    token,
    expectStatus: 200,
  });

  // Delete a key
  await request('DELETE', `/api/keys/${keyId}`, {
    token,
    expectStatus: 204,
  });
}

async function flow2_sidebarChecksOnboarding() {
  console.log('\n--- Flow 2: Sidebar checks onboarding status & config ---');

  // Login first
  const login = await request('POST', '/api/auth/login', {
    body: { email: 'sidebar@helixis.com', password: 'testpass' },
    expectStatus: 200,
  });
  const token = login.data?.token;
  const userId = login.data?.userId;

  // Check onboarding status
  const onboarding = await request('GET', `/api/users/${userId}/onboarding-status`, {
    token,
    expectStatus: 200,
  });
  assert('Onboarding has completed flag', onboarding.data?.completed !== undefined);
  assert('Onboarding has steps object', !!onboarding.data?.steps);
  assert('Steps include accountCreated', onboarding.data?.steps?.accountCreated !== undefined);
  assert('Steps include keysAdded', onboarding.data?.steps?.keysAdded !== undefined);
  assert('Steps include googleApiConfigured', onboarding.data?.steps?.googleApiConfigured !== undefined);
  assert('Steps include appfolioConnected', onboarding.data?.steps?.appfolioConnected !== undefined);
  assert('Steps include buildiumConnected', onboarding.data?.steps?.buildiumConnected !== undefined);

  // Fetch user config
  const config = await request('GET', `/api/users/${userId}/config`, {
    token,
    expectStatus: 200,
  });
  assert('Config has theme', !!config.data?.theme);
  assert('Config has defaultService', !!config.data?.defaultService);
  assert('Config has sidebarPosition', !!config.data?.sidebarPosition);
  assert('Config has enabledIntegrations', Array.isArray(config.data?.enabledIntegrations));
  assert('Integrations include google', config.data?.enabledIntegrations?.includes('google'));
  assert('Integrations include appfolio', config.data?.enabledIntegrations?.includes('appfolio'));
  assert('Integrations include buildium', config.data?.enabledIntegrations?.includes('buildium'));
  assert('Config has googleConfig', !!config.data?.googleConfig);
  assert('Config has appfolioConfig', !!config.data?.appfolioConfig);
  assert('Config has buildiumConfig', !!config.data?.buildiumConfig);

  // Check integration health
  const integrations = await request('GET', `/api/integrations/${userId}`, {
    token,
    expectStatus: 200,
  });
  assert('Integrations is array', Array.isArray(integrations.data));
  const intServices = integrations.data?.map(i => i.service) || [];
  assert('Integration health has google', intServices.includes('google'));
  assert('Integration health has appfolio', intServices.includes('appfolio'));
  assert('Integration health has buildium', intServices.includes('buildium'));

  // Check google integration has quota details
  const googleInt = integrations.data?.find(i => i.service === 'google');
  assert('Google integration is connected', googleInt?.status === 'connected');
  assert('Google integration has API details', !!googleInt?.details);

  // Check appfolio integration details
  const appfolioInt = integrations.data?.find(i => i.service === 'appfolio');
  assert('AppFolio integration is connected', appfolioInt?.status === 'connected');

  // Refresh integrations
  const refresh = await request('POST', `/api/integrations/${userId}/refresh`, {
    token,
    expectStatus: 200,
  });
  assert('Refresh returns refreshed flag', refresh.data?.refreshed === true);
  assert('Refresh returns updated statuses', Array.isArray(refresh.data?.statuses));
}

async function flow3_errorHandling() {
  console.log('\n--- Flow 3: Error handling ---');

  // Request without auth token → 401
  await request('GET', '/api/keys?userId=test', {
    expectStatus: 401,
  });

  await request('GET', '/api/users/test-user/onboarding-status', {
    expectStatus: 401,
  });

  await request('GET', '/api/integrations/test-user', {
    expectStatus: 401,
  });

  // Login to get token for remaining tests
  const login = await request('POST', '/api/auth/login', {
    body: { email: 'test@helixis.com', password: 'pass' },
    expectStatus: 200,
  });
  const token = login.data?.token;

  // GET /api/keys without userId → 400
  await request('GET', '/api/keys', {
    token,
    expectStatus: 400,
  });

  // GET /api/keys/nonexistent-id → 404
  await request('GET', '/api/keys/nonexistent-id', {
    token,
    expectStatus: 404,
  });

  // Verify token endpoint
  const verify = await request('POST', '/api/auth/verify-token', {
    body: { token },
    expectStatus: 200,
  });
  assert('Verify token returns valid', verify.data?.valid === true);

  // Logout
  await request('POST', '/api/auth/logout', {
    expectStatus: 200,
  });
}

async function main() {
  console.log(`\nHelixis Mock API Test Suite`);
  console.log(`Base URL: ${BASE_URL}`);
  console.log('='.repeat(60));

  try {
    await flow1_onboardingSavesKeys_sidebarReads();
    await flow2_sidebarChecksOnboarding();
    await flow3_errorHandling();
  } catch (err) {
    console.error('\nFATAL ERROR:', err.message);
    process.exit(2);
  }

  // Print summary
  console.log('\n' + '='.repeat(60));
  console.log('TEST RESULTS');
  console.log('='.repeat(60));
  for (const r of results) {
    const icon = r.status === 'PASS' ? '[PASS]' : '[FAIL]';
    const detail = r.detail ? ` — ${r.detail}` : '';
    console.log(`  ${icon} ${r.name}${detail}`);
  }
  console.log('='.repeat(60));
  console.log(`  Total: ${passed + failed}  |  Passed: ${passed}  |  Failed: ${failed}`);
  console.log('='.repeat(60));

  if (failed > 0) {
    console.log('\nSome tests FAILED.');
    process.exit(1);
  } else {
    console.log('\nAll tests PASSED!');
    process.exit(0);
  }
}

main();
