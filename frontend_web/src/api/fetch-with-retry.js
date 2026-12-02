// Only reads may be retried. Writes must never be replayed automatically.
function pause(ms, signal) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const finish = () => { signal?.removeEventListener('abort', abort); resolve(); };
    const timer = setTimeout(finish, ms);
    const abort = () => { clearTimeout(timer); reject(signal.reason); };
    signal?.addEventListener('abort', abort, { once: true });
  });
}

export async function fetchWithRetry(url, options = {}, { timeout = 15000, delays = [700, 1500], fetcher = fetch } = {}) {
  const { signal, ...request } = options;
  const read = (request.method || 'GET').toUpperCase() === 'GET' && request.body == null;
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted();
    const deadline = AbortSignal.timeout(timeout);
    try {
      const response = await fetcher(url, {
        ...request,
        signal: signal ? AbortSignal.any([signal, deadline]) : deadline
      });
      if (!read || ![502, 503, 504].includes(response.status) || attempt >= delays.length) return response;
      await response.body?.cancel();
    } catch (error) {
      if (signal?.aborted) throw signal.reason;
      const temporary = error instanceof TypeError || error.name === 'TimeoutError';
      if (!read || !temporary || attempt >= delays.length) throw error;
    }
    await pause(delays[attempt], signal);
  }
}
