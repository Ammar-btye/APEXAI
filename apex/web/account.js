import { validEmail } from './email.js';
const el = id => document.getElementById(id);

async function request(url,body) {
  const response = await fetch(url, body ? {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
  } : {cache:'no-store'});
  if (response.status === 401 && url === '/account') location.replace('/');
  const data = await response.json().catch(()=>null);
  if (!response.ok || !data || data.error)
    throw new Error(data?.error || data?.message || 'Could not reach the local account service.');
  return data;
}

export const accountAction = (action,fields={}) => request('/account',{action,...fields});

export async function signIn() {
  const form = el('login-form');
  const submit = el('submit-login');
  const error = el('auth-error');
  let register = false;
  let account;
  try { account = await request('/account'); }
  catch {
    error.textContent = 'Start the ApexAI companion on this Mac, then refresh this page.';
    return;
  }
  if (account.user) {
    el('account-label').textContent = account.user.name;
    el('logout').onclick = async () => {
      try {
        await request('/api/auth/sign-out',{});
        location.replace('/');
      } catch { window.alert('Sign-out could not be confirmed. Check the local receiver and retry.'); }
    };
    el('access').hidden = true;
    el('workspace').hidden = false;
    return account;
  }
  submit.disabled = false;
  el('switch-login').onclick = () => {
    register = !register;
    el('name-field').hidden = el('account-name').disabled = !register;
    el('account-name').required = register;
    el('password-hint').hidden = !register;
    el('password').autocomplete = register ? 'new-password' : 'current-password';
    el('password').minLength = register ? 12 : 1;
    el('access-title').textContent = submit.textContent = register ? 'Create account' : 'Sign in';
    el('switch-login').textContent = register ? 'Already registered? Sign in' : 'Create an account';
    error.textContent = '';
  };
  const input = el('login-code');
  const resend = el('resend-code');
  const change = el('change-email');
  const info = el('login-info');
  const intro = info.textContent;
  let challenge, timer, deadline=0;
  function countdown() {
    const seconds = Math.ceil((deadline-Date.now())/1000);
    resend.disabled = seconds>0;
    resend.textContent = seconds>0 ? 'Resend code in '+seconds+'s' : 'Resend code';
    if (seconds<=0) clearInterval(timer);
  }
  function showStep(id) {
    clearInterval(timer);
    challenge=id;
    const verifying=!!id;
    for (const field of ['email-field','password-field','switch-login','providers']) el(field).hidden=verifying;
    el('name-field').hidden=el('password-hint').hidden=verifying || !register;
    el('code-field').hidden=input.disabled=resend.hidden=change.hidden=!verifying;
    input.required=verifying;
    input.value='';
    const label=register?'Create account':'Sign in';
    el('access-title').textContent=verifying?'Verify your email':label;
    submit.textContent=verifying?'Verify email':label;
    info.textContent=verifying?'Enter the code sent to '+el('email').value.trim()+'. It expires in 10 minutes.':intro;
    if (verifying) {
      deadline=Date.now()+60000;
      timer=setInterval(countdown,1000);
      timer.unref?.();
      countdown();
      input.focus();
    } else el('email').focus();
  }
  async function send(action) {
    if (submit.disabled) return;
    submit.disabled=change.disabled=resend.disabled=el('switch-login').disabled=true;
    error.textContent='';
    for (const field of ['account-name','email','password']) el(field).readOnly=true;
    const name=el('account-name').value.trim();
    const email=el('email').value.trim();
    try {
      if (!validEmail(email)) throw new Error('Enter a valid email address, such as driver@example.com.');
      if (register && !name) throw new Error('Enter your driver name.');
      const body={email,password:el('password').value,...(register?{name}:{})};
      if (challenge && action==='submit') Object.assign(body,{challenge,code:input.value.trim()});
      if (action==='cancel') Object.assign(body,{challenge,cancel:true});
      const data=await request('/api/auth/'+(register?'sign-up':'sign-in')+'/email',body);
      if (action==='cancel') return showStep(null);
      if (data.challenge) return showStep(data.challenge);
      if (!data.verified) throw new Error('Sign-in failed. Check your credentials.');
      clearInterval(timer);
      location.replace('/');
    } catch (problem) {
      error.textContent=problem.message;
    } finally {
      submit.disabled=change.disabled=el('switch-login').disabled=false;
      for (const field of ['account-name','email','password']) el(field).readOnly=!!challenge;
      if (challenge) countdown();
    }
  }
  form.onsubmit=event=>{event.preventDefault();return send('submit');};
  resend.onclick=()=>send('resend');
  change.onclick=()=>send('cancel');
  for (const provider of account.providers) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Continue with '+(provider==='apple'?'Apple':'Google');
    button.onclick = async () => {
      try {
        const result = await request('/api/auth/sign-in/social',{provider,callbackURL:'/'});
        location.assign(result.url);
      } catch (problem) { error.textContent = problem.message; }
    };
    el('providers').append(button);
  }
}
