import { verification, mailer } from './verification.js';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';
import { Kysely } from 'kysely';
import { NodeSqliteDialect } from '@better-auth/kysely-adapter/node-sqlite-dialect';
import { postgresOptions, authOptions, authDatabase, postgres } from './database.js';
import { betterAuth } from 'better-auth';
import { getMigrations } from 'better-auth/db/migration';
import { fromNodeHeaders, toNodeHandler } from 'better-auth/node';
import { saveSession, loadSessions } from './history.js';

function providers(origin) {
  const options = {};
  for (const name of ['google','apple']) {
    const clientId = process.env[name.toUpperCase()+'_CLIENT_ID'];
    const clientSecret = process.env[name.toUpperCase()+'_CLIENT_SECRET'];
    if (clientId && clientSecret && (name !== 'apple' || origin.startsWith('https://')))
      options[name] = {clientId,clientSecret};
  }
  return options;
}

// Only loopback clients can reach the companion. An explicitly configured
// HTTPS origin also supports a local TLS reverse proxy for social callbacks.
export function localOrigin(req) {
  if (!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) return;
  const host = req.headers.host;
  if (process.env.APEX_ORIGIN) {
    const url = new URL(process.env.APEX_ORIGIN);
    if (url.protocol === 'https:' && host === url.host) return url.origin;
  }
  if (/^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(host)
    && Number(host.split(':').at(-1)) === req.socket.localPort) return 'http://'+host;
}

export function accounts(file = ':memory:',send=mailer(process.env)) {
  if (file !== ':memory:') mkdirSync(dirname(file),{recursive:true,mode:0o700});
  const db = new DatabaseSync(file);
  if (file !== ':memory:') chmodSync(file,0o600);
  db.exec(`
    PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS apex_config (id INTEGER PRIMARY KEY, secret TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS apex_driver (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL COLLATE NOCASE,
      device TEXT NOT NULL, pairing TEXT NOT NULL, history TEXT NOT NULL DEFAULT '[]',
      UNIQUE (owner,name,device)
    );
    CREATE TABLE IF NOT EXISTS apex_preferences (
      owner TEXT PRIMARY KEY, selected TEXT, intensity INTEGER, voice INTEGER
    );
  `);
  db.prepare('INSERT OR IGNORE INTO apex_config VALUES(1,?)').run(randomBytes(48).toString('hex'));
  const {secret} = db.prepare('SELECT secret FROM apex_config WHERE id=1').get();
  const config = {...authOptions,database:db,secret};
  // Dev and preview may start together against the same database. Refresh
  // the migration plan if another process won a table creation race.
  async function migrate() {
    for (let attempt=0; ; attempt++) {
      try {
        const plan = await getMigrations(config);
        await plan.runMigrations();
        return;
      } catch (error) {
        if (attempt >= 5 || error.code !== 'ERR_SQLITE_ERROR' ||
            !/already exists|duplicate column name/i.test(error.message)) throw error;
      }
    }
  }
  const queries = new Kysely({dialect:new NodeSqliteDialect({database:db})});
  return accountService(queries,config,migrate(),()=>db.close(),send,'account');
}

export function postgresAccounts(url,secret,send=mailer(process.env)) {
  const db = postgres(url);
  const config = {...postgresOptions,database:authDatabase(db),secret};
  return accountService(db.withSchema('apexai'),config,Promise.resolve(),()=>db.destroy(),send,'accounts');
}

function accountService(db,config,ready,close,send,table) {
  const authenticate = verification(db,table,send);
  const instances = new Map();
  function authFor(origin) {
    if (!instances.has(origin)) {
      const socialProviders = providers(origin);
      const auth = betterAuth({...config,baseURL:origin,socialProviders,
        trustedOrigins:socialProviders.apple ? [origin,'https://appleid.apple.com'] : [origin]});
      instances.set(origin,{auth,handle:toNodeHandler(auth)});
    }
    return instances.get(origin);
  }

  const driverQuery = (owner,id) => db.selectFrom('apex_driver')
    .where('owner','=',owner).where('id','=',id);
  const find = (owner,id) => typeof id === 'string' &&
    driverQuery(owner,id).select(['id','name','device','pairing']).executeTakeFirst();

  function preferences(owner,values) {
    return db.insertInto('apex_preferences').values({owner,...values})
      .onConflict(oc=>oc.column('owner').doUpdateSet(values)).execute();
  }

  async function save(owner,id,record) {
    // Compare the previous snapshot on write so two clients cannot silently
    // drop each other's sessions. Re-merge if another client saved first.
    for (let attempt=0; attempt<3; attempt++) {
      const row = await driverQuery(owner,id).select('history').executeTakeFirst();
      if (!row) return;
      let history;
      const snapshot = {getItem:()=>row.history,setItem:(_,data)=>{history=data;}};
      if (!saveSession(snapshot,record)) return {saved:false};
      const result = await db.updateTable('apex_driver').set({history})
        .where('owner','=',owner).where('id','=',id).where('history','=',row.history)
        .executeTakeFirst();
      if (result.numUpdatedRows) return {saved:true};
    }
    return {saved:false};
  }

  async function action(owner,body) {
    const {action,id,device} = body;
    if (action === 'create') {
      const name = typeof body.name === 'string' && body.name.trim();
      if (!name || name.length>32 || !['PS5','PC'].includes(device)) return;
      const driver = {id:randomUUID(),name,device};
      const result = await db.insertInto('apex_driver').values({...driver,owner,pairing:randomUUID()})
        .onConflict(oc=>oc.doNothing()).executeTakeFirst();
      return result.numInsertedOrUpdatedRows ? driver : {error:'This profile already exists.'};
    }
    if (action === 'preferences' && [1,2].includes(body.intensity) && typeof body.voice === 'boolean') {
      await preferences(owner,{intensity:body.intensity,voice:Number(body.voice)});
      return {saved:true};
    }
    if (action === 'select') {
      if (id === null) {
        await preferences(owner,{selected:null});
        return {sessions:[]};
      }
      if (typeof id !== 'string') return;
      const row = await driverQuery(owner,id).select('history').executeTakeFirst();
      if (!row) return;
      await preferences(owner,{selected:id});
      return {sessions:loadSessions({getItem:()=>row.history},id)};
    }
    if (action === 'save' && typeof id === 'string' && body.record?.driver === id && body.record.source === 'live')
      return save(owner,id,body.record);
  }
  return {
    ready,find,action,close,
    async session(req,origin) {
      await ready;
      return authFor(origin).auth.api.getSession({headers:fromNodeHeaders(req.headers)});
    },
    async valid(session) {
      if (Date.now() >= session.expiresAt.getTime()) return false;
      return !!await db.selectFrom('session').select('id')
        .where('id','=',session.id).where('userId','=',session.userId).executeTakeFirst();
    },
    async handle(req,res,origin) {
      await ready;
      req.headers['x-apex-address'] = req.socket.remoteAddress;
      const path = new URL(req.url,origin).pathname;
      const instance = authFor(origin);
      if (path === '/api/auth/sign-up/email' || path === '/api/auth/sign-in/email')
        return authenticate(req,res,instance.auth,path.includes('sign-up'));
      if (!['/api/auth/sign-out','/api/auth/sign-in/social','/api/auth/callback/google',
        '/api/auth/callback/apple','/api/auth/get-session'].includes(path))
        return res.writeHead(404).end();
      return instance.handle(req,res);
    },
    async describe(user,origin) {
      const [drivers,preferences] = user ? await Promise.all([
        db.selectFrom('apex_driver').select(['id','name','device']).where('owner','=',user.id).orderBy('name').execute(),
        db.selectFrom('apex_preferences').select(['selected','intensity','voice']).where('owner','=',user.id).executeTakeFirst(),
      ]) : [[],undefined];
      return {providers:Object.keys(providers(origin)),user:user && {id:user.id,name:user.name,email:user.email},
        drivers,preferences};
    },
  };
}
