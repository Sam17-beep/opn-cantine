import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { startTestDb, stopTestDb, resetCollections, seedEmployee, seedTransaction } from '@/test/db';
import { createAdminToken } from '@/lib/infrastructure/auth/admin-token';
import { zonedParts } from '@/lib/domain/leaderboard';
import { GET } from './route';

beforeAll(async () => {
  process.env.ADMIN_PIN = '1234';
  process.env.BASIC_AUTH_PASSWORD = 'test-password';
  await startTestDb('cantine_year_in_review_tests');
});
afterAll(() => stopTestDb());
beforeEach(() => resetCollections());

function request(query: string, token: string | null = createAdminToken()): NextRequest {
  return new NextRequest(`http://localhost/api/analytics/year-in-review${query}`, {
    headers: token ? { 'x-admin-token': token } : {},
  });
}

describe('GET /api/analytics/year-in-review', () => {
  it('rejects a request without a valid admin token', async () => {
    expect((await GET(request('', null))).status).toBe(401);
  });

  it.each(['abc', '1999', '9999', '2026.5'])('rejects year=%s', async (year) => {
    expect((await GET(request(`?year=${year}`))).status).toBe(400);
  });

  it('defaults to the current year and names the top spender', async () => {
    await seedEmployee({ cardNumber: 'card-a', employeeNumber: '111' });
    await seedTransaction({ cardNumber: 'card-a', totalAmount: 12, timestamp: new Date() });

    const response = await GET(request(''));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.year).toBe(zonedParts(new Date()).year);
    expect(body.totals).toMatchObject({ revenue: 12, sales: 1 });
    expect(body.champions.overall).toEqual({ employeeNumbers: ['111'], value: 12, tied: false });
  });
});
