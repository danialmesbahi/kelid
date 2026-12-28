// HTTP/1.1 browsers can run out of connections before the next tab even
// downloads its HTML. Let one visible tab own the stream for this origin.
const liveKey = 'boomag-live-v1';

function subscribe(signal: AbortSignal, receive: (version: string) => void, retry: () => void) {
  let channel: BroadcastChannel | undefined;
  let current: string | undefined;

  function listen() {
    if (signal.aborted) return;
    const stream = new EventSource('/mag/_live');
    stream.onmessage = ({ data }) => {
      if (signal.aborted) return;
      current = data;
      channel?.postMessage(data);
      receive(data);
    };
    stream.onerror = () => {
      if (!signal.aborted && stream.readyState === EventSource.CLOSED) retry();
    };
    signal.addEventListener('abort', () => stream.close(), { once: true });
  }

  if (!navigator.locks || !window.BroadcastChannel) return listen();
  try {
    channel = new BroadcastChannel(liveKey);
  } catch {
    return listen();
  }
  signal.addEventListener('abort', () => channel?.close(), { once: true });
  channel.onmessage = ({ data }) => {
    if (signal.aborted) return;
    if (data === null) {
      // A publication may have happened between rendering the HTML and joining.
      if (current) channel?.postMessage(current);
    } else if (typeof data === 'string') receive(data);
  };
  channel.postMessage(null);
  void navigator.locks
    .request(liveKey, { signal }, () => {
      if (signal.aborted) return;
      listen();
      // Releasing the lock hands the stream to the next visible reader.
      return new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));
    })
    .catch(() => {
      if (signal.aborted) return;
      channel?.close();
      channel = undefined;
      listen();
    });
}

// Only server-rendered magazine pages have an edition. Static previews and
// the homepage never subscribe. EventSource resumes with the latest edition.
export function watchMagazine(main: HTMLElement, refresh: (signal: AbortSignal) => Promise<void>) {
  if (!main.dataset.magVersion || !window.EventSource) return;
  let session: AbortController | undefined;
  let request: AbortController | undefined;
  let retry: number | undefined;

  function stop() {
    session?.abort();
    session = undefined;
    request?.abort();
    clearTimeout(retry);
  }
  function reconnect() {
    stop();
    retry = window.setTimeout(resume, 4000);
  }
  function resume() {
    if (document.hidden || session) return;
    clearTimeout(retry);
    session = new AbortController();
    let last: string | undefined;
    function receive(version: string) {
      // Joining tabs can cause the same edition to be broadcast again.
      if (version === last) return;
      last = version;
      // A quick withdrawal can restore the current edition mid-fetch.
      request?.abort();
      if (version === main.dataset.magVersion) return;
      const controller = new AbortController();
      request = controller;
      void refresh(controller.signal).catch(() => {
        if (!controller.signal.aborted) reconnect();
      });
    }
    subscribe(session.signal, receive, reconnect);
  }
  function visibility() {
    if (document.hidden) stop();
    else resume();
  }
  resume();
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('pagehide', stop);
  window.addEventListener('pageshow', resume);
  return () => {
    stop();
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('pagehide', stop);
    window.removeEventListener('pageshow', resume);
  };
}

// Preserve the search input, focus and on-screen keyboard. An unrelated
// publication must also leave a reader's video and reading position alone.
export function updateMagazine(main: HTMLElement, next: HTMLElement) {
  const sections = main.dataset.story ? ['.bm-intro', '.bm-prose', '.bm-updated', '.bm-related'] : ['#bm-results'];
  for (const selector of sections) {
    const current = main.querySelector(selector);
    const incoming = next.querySelector(selector);
    if (!incoming) current?.remove();
    else if (!current) (selector === '.bm-updated' ? main.querySelector('.bm-story')! : main).append(incoming);
    else if (selector === '#bm-results' || !current.isEqualNode(incoming)) current.replaceWith(incoming);
  }
  if (next.dataset.story) main.dataset.story = next.dataset.story;
  main.dataset.magVersion = next.dataset.magVersion!;
}
