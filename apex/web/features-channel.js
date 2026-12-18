// Only the dashboard owns the paired stream. Share a small view of the
// current run with its own Features tab, never the account or raw traces.
const READY = 'apex:features-ready';
const UPDATE = 'apex:features-update';
const expiry = 2000;

export function featureSnapshot(run, sample, circuit, driver) {
  return {
    report:run.setupReport,
    carSetup:run.record.carSetup,
    circuit, driver, conditions:sample.conditions, lap:sample.lap,
    paused:!!sample.paused,
    mode:sample.mode === 18 ? 'Time Trial' : sample.mode>=5 && sample.mode<=14 ? 'Qualifying' : 'F1 25'
  };
}

export function featurePublisher(browser) {
  let tab, snapshot, received, sent;
  function send() {
    if (!tab || tab.closed) return;
    sent = Date.now();
    const fresh = snapshot && sent-received < expiry;
    tab.postMessage({type:UPDATE, at:received, snapshot:fresh ? snapshot : null},browser.location.origin);
  }
  browser.addEventListener?.('message',event=>{
    if (tab && event.source===tab && event.origin===browser.location.origin && event.data?.type===READY) send();
  });
  function clear() {
    snapshot = null;
    send();
  }
  browser.addEventListener?.('pagehide',clear);
  return {
    open() {
      if (tab && !tab.closed) {
        try {
          if (tab.location.pathname==='/features.html') {
            tab.focus();
            send();
            return;
          }
        } catch { /* The previous tab navigated away. */ }
      }
      tab = browser.open('/features.html','_blank');
      if (!tab) browser.alert('Allow pop-ups for this site to open Features alongside your dashboard.');
    },
    publish(next) {
      received = Date.now();
      const changed = next.report!==snapshot?.report || next.lap!==snapshot?.lap ||
        next.paused!==snapshot?.paused;
      snapshot = next;
      if (changed || received-sent>=750) send();
    },
    clear
  };
}

export function subscribeFeatures(browser, render) {
  const parent = browser.opener;
  let timer;
  function clear() {
    clearTimeout(timer);
    render(null);
  }
  function request() {
    if (parent && !parent.closed) parent.postMessage({type:READY},browser.location.origin);
  }
  browser.addEventListener('message',event=>{
    if (!parent || event.source!==parent || event.origin!==browser.location.origin || event.data?.type!==UPDATE) return;
    const {snapshot,at} = event.data;
    const remaining = expiry-(Date.now()-at);
    if (!snapshot || !Number.isFinite(remaining) || remaining<=0 || parent.closed) return clear();
    clearTimeout(timer);
    render(snapshot);
    timer = setTimeout(clear,Math.min(expiry,remaining));
  });
  browser.addEventListener('pagehide',clear);
  browser.addEventListener('pageshow',request);
  clear();
  request();
}
