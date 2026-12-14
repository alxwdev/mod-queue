import { getPrisma, resetDemoData } from '@modqueue/api';
import { POST } from './route';

// A factory, not automock: the real package loads its seed, which imports faker (ES modules only).
jest.mock('@modqueue/api', () => ({
  getPrisma: jest.fn(() => 'prisma client'),
  resetDemoData: jest.fn(() => Promise.resolve({ visiblePending: 500 })),
}));

const resetDemoDataMock = jest.mocked(resetDemoData);

describe('POST /api/test/reset', () => {
  const flag = process.env.E2E_TEST_ROUTES;
  const vercelEnv = process.env.VERCEL_ENV;

  beforeEach(() => {
    resetDemoDataMock.mockClear();
  });

  afterEach(() => {
    if (flag === undefined) delete process.env.E2E_TEST_ROUTES;
    else process.env.E2E_TEST_ROUTES = flag;
    if (vercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = vercelEnv;
  });

  // One wrong variable in Vercel must not let anyone replace the data of the live demo.
  it('answers 404 in a Vercel production deployment, also when E2E_TEST_ROUTES is "1"', async () => {
    process.env.E2E_TEST_ROUTES = '1';
    process.env.VERCEL_ENV = 'production';

    const response = await POST();

    expect(response.status).toBe(404);
    expect(resetDemoDataMock).not.toHaveBeenCalled();
  });

  it('answers 404 when E2E_TEST_ROUTES is not set', async () => {
    delete process.env.E2E_TEST_ROUTES;

    const response = await POST();

    expect(response.status).toBe(404);
    expect(resetDemoDataMock).not.toHaveBeenCalled();
  });

  // .env.example has an empty value.
  it.each(['', '0', 'true'])('answers 404 when E2E_TEST_ROUTES is "%s"', async (value) => {
    process.env.E2E_TEST_ROUTES = value;

    const response = await POST();

    expect(response.status).toBe(404);
    expect(resetDemoDataMock).not.toHaveBeenCalled();
  });

  it('resets the data to the e2e preset once when E2E_TEST_ROUTES is "1"', async () => {
    process.env.E2E_TEST_ROUTES = '1';

    const response = await POST();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ visiblePending: 500 });
    expect(resetDemoDataMock).toHaveBeenCalledTimes(1);
    expect(resetDemoDataMock).toHaveBeenCalledWith(getPrisma(), 'e2e', expect.any(Date));
  });
});
