import { validEmail } from './web/email.js';
import { createHmac, randomInt, randomBytes, timingSafeEqual } from 'node:crypto';
import { verifyPassword } from 'better-auth/crypto';

export function mailer({RESEND_API_KEY,APEX_EMAIL_FROM}) {
  return async (email,code)=>{
    if (!RESEND_API_KEY || !APEX_EMAIL_FROM) throw new Error('Missing email configuration');
    const response = await fetch('https://api.resend.com/emails',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{Authorization:'Bearer '+RESEND_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({from:APEX_EMAIL_FROM,to:[email],subject:'Your ApexAI verification code',
        text:'Your ApexAI code is '+code+'. It expires in 10 minutes. Never share it. If you did not request this, ignore this email.'}),
    });
    if (!response.ok) throw new Error('Delivery failed');
  };
}

// The companion runs in one process. Restarting discards outstanding codes.
export function verification(db,table,send,now=Date.now) {
  const pending = new Map();
  const sending = new Set();
  const key = randomBytes(32);
  const digest = (...values)=>createHmac('sha256',key).update(JSON.stringify(values)).digest();
  let windowStart = now(), requests = 0;
  return async function authenticate(req,res,auth,signup) {
    function reply(status,message,extra={}) {
      res.writeHead(status,{'Content-Type':'application/json'});
      res.end(JSON.stringify({message,...extra}));
    }
    if (req.method !== 'POST' || req.headers['content-type']?.split(';')[0] !== 'application/json')
      return reply(400,'Expected a JSON form.');
    if (now()-windowStart >= 60000) { windowStart=now(); requests=0; }
    if (++requests > 40) return reply(429,'Too many attempts. Try again in a minute.');
    let raw = '';
    req.setEncoding('utf8');
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 4096) return reply(413,'Form too large.');
    }
    let body;
    try { body=JSON.parse(raw); } catch { return reply(400,'Invalid form.'); }
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const {password,code,challenge} = body || {};
    if (!validEmail(email)) return reply(400,'Enter a valid email address, such as driver@example.com.');
    if (signup && (!name || name.length>32)) return reply(400,'Enter a driver name up to 32 characters.');
    if (typeof password !== 'string' || !password || password.length>128 || (signup && password.length<12))
      return reply(400,'Use a password of 12–128 characters.');
    for (const [address,item] of pending) if (item.expires<=now()) pending.delete(address);
    const previous = pending.get(email);
    if (body.cancel===true) {
      if (previous && previous.id===challenge) previous.hash=null;
      return reply(200,'Cancelled');
    }
    const invalid = ()=>reply(400,'Invalid or expired code. Try again or request a new code.');
    if (code !== undefined) {
      if (!previous || challenge!==previous.id || !previous.hash) return invalid();
      previous.tries--;
      if (typeof code!=='string' || !timingSafeEqual(previous.hash,digest(previous.id,email,password,signup,code))) {
        if (!previous.tries) previous.hash=null;
        return invalid();
      }
      pending.delete(email);
      await db.updateTable('user').set({emailVerified:table==='account' ? 1 : true})
        .where('id','=',previous.userId).where('email','=',email).execute();
      const result = await auth.api.signInEmail({body:{email,password,rememberMe:true},
        headers:new Headers({origin:req.headers.origin}),asResponse:true});
      if (!result.ok) return reply(401,'Invalid email or password.');
      res.setHeader('Set-Cookie',result.headers.getSetCookie());
      return reply(200,'Verified',{verified:true});
    }
    if (sending.has(email)) return reply(429,'A request is already in progress.');
    if (previous && previous.sent+60000>now())
      return reply(429,'Please wait before requesting another code.',{retryAfter:Math.ceil((previous.sent+60000-now())/1000)});
    const item = {id:randomBytes(24).toString('hex'),sent:now(),expires:now()+600000,tries:5};
    sending.add(email);
    const prompt = ()=>reply(200,'Check your email.',{challenge:item.id});
    try {
      if (signup) await auth.api.signUpEmail({body:{email,name,password}});
      const row = await db.selectFrom('user as u').innerJoin(table+' as a','a.userId','u.id')
        .select(['u.id','a.password']).where('u.email','=',email).where('a.providerId','=','credential').executeTakeFirst();
      if (!row?.password || !await verifyPassword({hash:row.password,password})) {
        return signup ? prompt() : reply(401,'Invalid email or password.');
      }
      const token = String(randomInt(1000000)).padStart(6,'0');
      await send(email,token);
      pending.set(email,item);
      item.userId=row.id;
      item.hash=digest(item.id,email,password,signup,token);
      return prompt();
    } catch {
      return reply(503,'We couldn’t send your code. Check the email address and try again.');
    } finally {
      sending.delete(email);
    }
  };
}
