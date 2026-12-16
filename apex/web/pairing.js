import { accountAction } from './account.js';

const el = id => document.getElementById(id);

export function connectDriver(account,{select,disconnect,receive}) {
  const picker = el('drivers');
  const drivers = account.drivers;
  let current, stream, channel, pairing;
  const info = text => { el('pair-info').textContent = text; };

  function list() {
    picker.replaceChildren();
    for (const item of [{id:'',name:'Add device'},...drivers]) {
      const option = document.createElement('option');
      option.value = item.id;
      option.textContent = item.device ? item.name+' · '+item.device : item.name;
      option.selected = item.id === (current?.id ?? '');
      picker.append(option);
    }
  }
  async function post(action,fields={}) {
    if (!channel) return info('Waiting for the local receiver.');
    const before = channel;
    try {
      const response = await fetch('/pairing',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({channel,action,...fields}),
      });
      if (!response.ok) {
        const message = await response.text();
        if (before === channel) info(message);
      }
    } catch {
      if (before === channel) info('Could not contact the receiver. Try again.');
    }
  }

  function render(state) {
    pairing = state;
    const check = state?.challenge;
    el('port').textContent = state?.port ?? '—';
    el('challenge').hidden = !check;
    el('start-check').hidden = !state?.listening || !!state.host || !!check;
    el('forget').hidden = !state?.host;
    el('confirm').hidden = !check?.candidate;
    el('retry-port').hidden = true;
    if (!state) return;
    if (check) {
      info('Keep the car stationary and unpaused. Press and release the brake '+
        check.target+' times with the throttle released.');
      el('count').textContent = check.count+' / '+check.target+' · '+check.seconds+' s remaining';
      if (check.candidate) el('confirm').textContent = 'Confirm '+current.device+' at '+check.candidate;
      if (check.count > check.target) info('Too many presses. Cancel and start a new check.');
      if (check.ambiguous) info('Multiple devices matched. Cancel and restart with only your game sending to this port.');
    } else if (state.host) {
      info('Paired to '+current.device+' at '+state.host+'. If the address changes, forget this device and pair again.');
      el('reason').textContent = 'Waiting for '+current.name+'’s '+current.device+'.';
    } else {
      info((state.expired ? 'Check expired. ' : '')+'Enter your destination IP and driver port in F1 25 with broadcast off. Stop the car, release both pedals and select Pair device.');
      el('reason').textContent = 'Pair your '+current.device+' to start live feedback.';
    }
  }

  async function activate(driver) {
    stream?.close();
    current = driver;
    channel = null;
    select(null,[]);
    list();
    render(null);
    el('driver-form').hidden = !!driver;
    el('driver-name').value = account.user.name;
    try {
      const result = await accountAction('select',{id:driver?.id ?? null});
      if (current !== driver) return;
      select(driver,result.sessions);
    } catch (problem) { return info(problem.message); }
    const source = new EventSource('/telemetry');
    stream = source;
    source.onerror = () => {
      if (source !== stream) return;
      channel = null;
      render(null);
      disconnect('Local receiver unavailable. Retrying automatically.');
      info('Waiting for the local receiver.');
    };
    source.onmessage = event => {
      if (source !== stream) return;
      const data = JSON.parse(event.data);
      if (data.signedOut || (data.channel && data.owner !== account.user.id)) {
        source.close();
        select(null,[]);
        location.replace('/');
        return;
      }
      if (data.channel) {
        channel = data.channel;
        el('addresses').textContent = data.addresses.join('\n') || 'Check Wi-Fi settings';
        if (driver) {
          info('Opening your driver port…');
          post('open',{driver:driver.id});
        } else info('Add a PS5 or PC to get your own UDP port.');
      }
      if (data.pairing && driver) render(data.pairing);
      if (data.error) {
        disconnect('UDP receiver unavailable.');
        info('Port unavailable ('+data.error+'). Assigning another port requires pairing again.');
        el('retry-port').hidden = false;
      }
      if (driver && pairing?.host && data.sample && Date.now()-data.sent < 500)
        receive(data.sample);
    };
  }

  picker.onchange = () => activate(drivers.find(d=>d.id===picker.value));
  el('switch-driver').onclick = () => activate(null);
  el('driver-form').onsubmit = async event => {
    event.preventDefault();
    const name = el('driver-name').value.trim();
    if (!name) return info('Enter your driver name.');
    const device = el('device').value;
    try {
      const driver = await accountAction('create',{name,device});
      drivers.push(driver);
      await activate(driver);
    } catch (problem) { info(problem.message); }
  };
  el('start-check').onclick = () => post('start');
  el('cancel').onclick = () => post('cancel');
  el('confirm').onclick = () => post('confirm',{
    candidate:pairing?.challenge?.candidate,remember:el('remember').checked,
  });
  el('unpair').onclick = el('forget').onclick = () => {
    if (!window.confirm('Forget the paired '+current.device+' for '+current.name+'? Lap history will be kept.')) return;
    pairing = null;
    disconnect('Waiting for pairing.');
    post('forget');
  };
  el('retry-port').onclick = () => post('port');
  return activate(drivers.find(d=>d.id===account.preferences?.selected));
}
