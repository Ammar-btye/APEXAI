import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';

export function postgres(connectionString) {
  const url = new URL(connectionString);
  if (url.searchParams.get('sslmode') === 'require') url.searchParams.set('sslmode','verify-full');
  const pool = new Pool({
    connectionString:url.href, enableChannelBinding:true, max:5,
    connectionTimeoutMillis:10000, idleTimeoutMillis:30000,
  });
  pool.on('error',err=>console.error('Idle Postgres connection closed',err.code));
  return new Kysely({dialect:new PostgresDialect({pool})});
}

// Schema-qualified queries also work through Neon's transaction pooler.
export function authDatabase(db) {
  return {db,type:'postgres',schemaName:'apexai',transaction:true};
}

export function signingSecret(file) {
  mkdirSync(dirname(file),{recursive:true,mode:0o700});
  try {
    writeFileSync(file,randomBytes(48).toString('hex'),{flag:'wx',mode:0o600});
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  const secret = readFileSync(file,'utf8').trim();
  if (secret.length < 32) throw new Error('Invalid ApexAI signing secret');
  return secret;
}

export const authOptions = {
  appName:'ApexAI',
  emailAndPassword:{autoSignIn:false,requireEmailVerification:true,enabled:true,minPasswordLength:12,maxPasswordLength:128},
  account:{accountLinking:{enabled:false}},
  advanced:{cookiePrefix:'apexai',ipAddress:{ipAddressHeaders:['x-apex-address']}},
  rateLimit:{enabled:true,storage:'database',window:60,max:90},
  session:{expiresIn:30*24*3600},
};

export const postgresOptions = {
  ...authOptions,account:{...authOptions.account,modelName:'accounts'},
};
