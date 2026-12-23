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

  const currentSlot = () => Math.floor((Date.now() / 1000 - 1606824023) / 12);

  it('measures lag for the live view from the newer of the heads behind it', async () => {
    vi.stubEnv('BLOB_ARCHIVE_URL', 'http://follower:8550/live/');
    fetchMock.mockImplementation(async (url: string) => {
      if (url === 'http://follower:8550/bloar/v1/heads/all/synced_to') {
        return Response.json({ synced_to: currentSlot() - 90 });
      }
      if (url === 'http://follower:8550/bloar/v1/heads/unfinalized/synced_to') {
        return Response.json({ synced_to: currentSlot() - 4 });
      }
      // The follower has no sync state for the view itself.
      return new Response(null, { status: 404 });
    });

    const { GET, body } = await getMetrics();
    expect(body.data.slotsBehind).toBe(4);

    await GET();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('asks for a physical head by its own name', async () => {
    vi.stubEnv('BLOB_ARCHIVE_URL', 'http://follower:8550/all');
    fetchMock.mockImplementation(async () => Response.json({ synced_to: currentSlot() - 90 }));

    const { body } = await getMetrics();
    expect(body.data.slotsBehind).toBe(90);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'http://follower:8550/bloar/v1/heads/all/synced_to',
    ]);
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
