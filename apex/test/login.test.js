import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { parseHTML } from 'linkedom';
import { signIn } from '../web/account.js';

test('signed-out UI supports account creation, login errors and configured social providers',async t=>{
  const html = readFileSync(new URL('../web/index.html',import.meta.url),'utf8');
  const {document} = parseHTML(html);
  const el = id => document.getElementById(id);
  const original = globalThis.fetch;
  globalThis.document = document;
  let redirect;
  globalThis.location = {replace:url=>{redirect=url;}};
  t.after(()=>{
    globalThis.fetch = original;
    delete globalThis.document;
    delete globalThis.location;
  });
  const requests = [];
  globalThis.fetch = async (url,opts)=>{
    requests.push(url);
    const payload = opts.body && JSON.parse(opts.body);
    if (url === '/account') return {ok:true,json:async()=>({providers:['google']})};
    if (url === '/api/auth/sign-up/email' && payload.name === 'Ammar')
      return {ok:true,json:async()=>(payload.code==='012345'?{verified:true}:{challenge:'abc'})};
    return {ok:false,json:async()=>({message:'Invalid email or password'})};
  };
  assert.equal(await signIn(),undefined);
  assert.ok(el('workspace').hidden);
  assert.equal(el('providers').textContent,'Continue with Google');
  el('email').value = 'local@example.org';
  el('password').value = 'only a test phrase';
  el('account-name').value = '';
  const submit = ()=>el('login-form').onsubmit({preventDefault(){}});
  await submit();
  assert.match(el('auth-error').textContent,/Invalid email/);
  el('switch-login').click();
  assert.equal(el('name-field').hidden,false);
  el('account-name').value = 'Ammar';
  await submit();
  assert.deepEqual(requests,['/account','/api/auth/sign-in/email','/api/auth/sign-up/email']);
  assert.equal(redirect,undefined);
  assert.equal(el('code-field').hidden,false);
  el('login-code').value='012345';
  await submit();
  assert.equal(redirect,'/');
});
