// TODO: Add the PostHog project key and its matching ingestion host before enabling.
// No analytics code or network request runs while this key is empty.
const POSTHOG_PROJECT_KEY = '';
const POSTHOG_HOST = 'https://us.i.posthog.com';

if (POSTHOG_PROJECT_KEY) {
  // PostHog's queued bootstrap keeps the site usable before the SDK arrives.
  const posthog = (window.posthog = window.posthog || []);
  posthog._i = posthog._i || [];
  posthog.init = function (key, config, name = 'posthog') {
    const instance = name === 'posthog' ? posthog : (posthog[name] = []);
    for (const method of ['capture', 'identify', 'opt_in_capturing', 'opt_out_capturing']) {
      instance[method] = (...args) => instance.push([method, ...args]);
    }
    posthog._i.push([key, config, name]);
  };
  posthog.init(POSTHOG_PROJECT_KEY, {
    api_host: POSTHOG_HOST,
    autocapture: false,
    // The SDK reads utm_* campaign properties from the unmodified page URL.
    capture_pageview: true,
    capture_pageleave: true,
    persistence: 'memory',
    disable_session_recording: true,
  });
  const script = document.createElement('script');
  script.async = true;
  script.src = `${POSTHOG_HOST.replace('.i.posthog.com', '-assets.i.posthog.com')}/static/array.js`;
  document.head.appendChild(script);
}
