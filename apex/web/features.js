import { subscribeFeatures } from './features-channel.js';
import { renderFeatures } from './features-render.js';

if (new URLSearchParams(location.search).has('demo')) {
  const {startDemo} = await import('./features-demo.js');
  startDemo(renderFeatures);
} else subscribeFeatures(window,renderFeatures);
for (const link of document.querySelectorAll('a[href="/"]')) {
  link.addEventListener('click',event=>{
    try {
      if (window.opener && !window.opener.closed && window.opener.location.origin===location.origin) {
        window.opener.focus();
        event.preventDefault();
      }
    } catch { /* Use the dashboard link if the opener has navigated away. */ }
  });
}
