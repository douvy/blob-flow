const fetchMock = vi.fn();

const ENV = [
  'BLOB_ARCHIVE_URL',
  'BLOB_ARCHIVE_TOKEN',
  'BLOB_ARCHIVE_NETWORK',
  'ARCHIVE_STATUS_URL',
  'CLOUDFLARE_ANALYTICS_TOKEN',
  'CLOUDFLARE_ZONE_ID',
];

/** The route caches at module level, so each test loads a fresh copy. */
async function getMetrics() {
  vi.resetModules();
  const { GET } = await import('./route');
  return { GET, body: await (await GET()).json() };
}

describe('GET /api/archive/metrics', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    ENV.forEach((name) => vi.stubEnv(name, ''));
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-01-31T12:00:00Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('asks nothing and reports nulls when no source is configured', async () => {
    const { body } = await getMetrics();
    expect(body.data).toEqual({ slotsBehind: null, uptime: null, usage: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('measures lag for a live view, which has no head of its own', async () => {
    vi.stubEnv('BLOB_ARCHIVE_URL', 'http://follower:8550/live/');
    const current = Math.floor((Date.now() / 1000 - 1606824023) / 12);
    fetchMock.mockImplementation(async () => 
      Response.json({
        heads: [
          { name: 'all', synced_to: current - 70 },
          { name: 'unfinalized', synced_to: current - 4, window_start: current - 100 },
        ],
      })
    );

    const { GET, body } = await getMetrics();
    expect(body.data.slotsBehind).toBe(4);
    expect(fetchMock.mock.calls[0][0]).toBe('http://follower:8550/bloar/v1/heads');

    await GET();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps the other sources when one fails, without leaking the reason', async () => {
    vi.stubEnv('ARCHIVE_STATUS_URL', 'http://gatus/endpoint');
    vi.stubEnv('CLOUDFLARE_ANALYTICS_TOKEN', 'test-token');
    vi.stubEnv('CLOUDFLARE_ZONE_ID', 'zone');
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('cloudflare')) {
        return Response.json({ data: null, errors: [{ message: 'secret detail' }] });
      }
      return Response.json(url.includes('uptimes') ? 0.999 : { events: [] });
    });

    const { body } = await getMetrics();
    expect(body.data.usage).toBeNull();
    expect(body.data.uptime).toMatchObject({ week: 0.999, month: 0.999 });
    expect(JSON.stringify(body)).not.toContain('secret detail');
  });
});
