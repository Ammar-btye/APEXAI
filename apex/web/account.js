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
  form.onsubmit = async event => {
    event.preventDefault();
    submit.disabled = true;
    error.textContent = '';
    const name = el('account-name').value.trim();
    try {
      if (register && !name) throw new Error('Enter your driver name.');
      const data = await request('/api/auth/'+(register?'sign-up':'sign-in')+'/email',{
        email:el('email').value.trim(),password:el('password').value,
        ...(register ? {name} : {rememberMe:true}),
      });
      if (!data.user) throw new Error('Sign-in failed. Check your credentials.');
      location.replace('/');
    } catch (problem) {
      error.textContent = problem.message;
      submit.disabled = false;
    }
  };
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
