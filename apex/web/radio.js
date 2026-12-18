import { classify, reading, observations } from '../radio.js';
import { activity } from '../live.js';

const phrases = ['Loud and clear.', 'Neutral.', 'Reverse.',
  ...Array.from({length:8},(_,i)=>'Gear '+(i+1)+'.'),
  ...Array.from({length:3},(_,i)=>'Sector '+(i+1)+'.')];

export function setupRadio(panel, snapshot, voice) {
  const box = document.createElement('section');
  box.className = 'briefing questions';
  box.innerHTML = `
    <h3>Ask the engineer</h3>
    <p>Try “What gear am I in?”, “Where did I lose time?” or “Setup advice”.</p>
    <form><input required maxlength="240" aria-label="Question for the engineer" placeholder="Ask about this run"><button>Ask</button></form>
    <button type="button" class="talk">Talk</button>
    <button type="button" class="install" hidden>Install US English speech recognition</button>
    <small class="privacy">On-device recognition only. Enable voice with M for spoken replies.</small>
    <p class="reply" role="status"></p><small class="metrics"></small>`;
  panel.querySelector('.drawer-head').after(box);
  const find = selector=>box.querySelector(selector);
  const input = find('input'), talk = find('.talk'), reply = find('.reply'), metrics = find('.metrics');
  const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  const clips = new Map();
  let request, mic;
  function warm() {
    if (!window.Audio || clips.size) return;
    phrases.forEach((text,i)=>{
      const clip = new window.Audio('/calls/'+i+'.wav');
      clip.preload = 'auto';
      clips.set(text,clip);
    });
  }
  // Native recognition must explicitly support offline processing.
  if (!Recognition || !('processLocally' in Recognition.prototype)) {
    talk.disabled = true;
    find('.privacy').textContent = 'On-device recognition unavailable. Type a question. M enables spoken replies.';
  }

  const install = find('.install');
  install.onclick = async () => {
    install.disabled = true;
    try {
      const ok = await Recognition.install({langs:['en-US'],processLocally:true});
      install.hidden = ok;
      reply.textContent = ok ? 'Ready. Select Talk.' : 'Language pack unavailable. Type a question.';
    } catch { reply.textContent = 'Could not install speech recognition. Type a question.'; }
    finally { install.disabled = false; }
  };

  function stopMic() {
    const old = mic;
    mic = null;
    talk.textContent = 'Talk';
    old?.abort();
  }
  function reset() {
    request?.abort();
    request = null;
    stopMic();
    if (voice.active?.radio) voice.stop();
    input.value = reply.textContent = metrics.textContent = '';
  }
  panel.addEventListener('close',reset);
  window.addEventListener?.('pagehide',reset);

  async function ask(text, start, source) {
    reset();
    input.value = text;
    const controller = request = new AbortController();
    const {s,run} = snapshot();
    if (!s || activity(s)) {
      reply.textContent = s ? activity(s) : 'Waiting for fresh telemetry.';
      return;
    }
    const intent = classify(text);
    let answer, route = 'Telemetry';
    if (intent === 'analysis') {
      const options = observations(run.record.laps.at(-1));
      route = 'Lap review';
      answer = 'Complete a valid reference lap and a comparison lap first.';
      if (options.length) {
        reply.textContent = 'Reviewing your last lap…';
        let index;
        try {
          const res = await fetch('/analysis',{method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({question:text,options}),signal:controller.signal});
          if (res.ok) index = (await res.json()).index;
        } catch { /* The largest measured loss remains available offline. */ }
        if (controller.signal.aborted) return;
        const current = snapshot();
        if (!current.s || current.run !== run || activity(current.s) || current.s.lap !== s.lap) {
          reply.textContent = 'Lap context changed. Ask again.';
          return;
        }
        const matched = Number.isInteger(index) && options[index];
        route = matched ? 'Qwen · lap review' : 'Lap review · local fallback';
        answer = matched || options[0];
      }
    } else answer = reading(intent,s,run);
    reply.textContent = answer;
    const elapsed = ()=> Math.round(performance.now()-start)+' ms';
    const result = route+' · '+source+' to text '+elapsed();
    metrics.textContent = result;
    if (!voice.level) return;
    const clip = clips.get(answer);
    voice.play({radio:true,priority:2,text:answer,seconds:Math.max(4,answer.split(' ').length*.55+1),
      clip:clip?.readyState >= 3 ? clip : null,
      onStart:()=>{ metrics.textContent = result+' · playback start '+elapsed(); },
      onError:()=>{ metrics.textContent = result+' · playback unavailable'; }});
  }

  find('form').onsubmit = event=>{
    event.preventDefault();
    const text = input.value.trim();
    if (text) return ask(text,performance.now(),'Send');
  };
  talk.onclick = ()=>{
    if (mic) { reset(); return; }
    reset();
    if (voice.active?.priority===3) {
      reply.textContent = 'Wait for the braking call to finish.';
      return;
    }
    voice.stop();
    const rec = mic = new Recognition();
    rec.lang = 'en-US';
    rec.processLocally = true;
    rec.interimResults = true;
    talk.textContent = 'Cancel';
    reply.textContent = 'Starting microphone…';
    let end;
    rec.onstart = ()=>{ if (mic===rec) reply.textContent = 'Listening…'; };
    rec.onspeechend = ()=>{ end = performance.now(); };
    rec.onresult = event=>{
      if (mic!==rec) return;
      const result = event.results[event.resultIndex];
      input.value = result[0].transcript.trim().slice(0,240);
      if (result.isFinal && input.value)
        ask(input.value,end ?? performance.now(),end==null?'Transcript':'Speech end');
    };
    rec.onerror = e=>{
      if (mic!==rec) return;
      stopMic();
      install.hidden = e.error!=='language-not-supported' || !Recognition.install;
      reply.textContent = e.error==='not-allowed' ? 'Allow microphone access or type below.' :
        e.error==='language-not-supported' ? 'Install on-device US English speech recognition or type a question.' :
        'No speech recognized. Try again or type a question.';
    };
    rec.onend = ()=>{
      if (mic!==rec) return;
      mic = null;
      talk.textContent = 'Talk';
      reply.textContent = 'No question recognized.';
    };
    try { rec.start(); } catch { rec.onerror({}); }
  };
  return {reset,warm,listening:()=>!!mic};
}
