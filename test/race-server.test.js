import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { WebSocket } from 'ws';
import { raceServer } from '../server.js';

function client(url, sockets, options, serverEnds) {
  const socket = new WebSocket(url, options);
  let serverClosed;
  socket.on('upgrade', response => {
    serverClosed = serverEnds.get(response.socket.localPort);
  });
  sockets.push(socket);
  const queue = [];
  const listeners = new Set();
  socket.on('message', data => {
    const message = JSON.parse(data);
    queue.push(message);
    for (const listener of listeners) listener();
  });
  return {
    socket,
    send: message => socket.send(JSON.stringify(message)),
    async ready() {
      await once(socket, 'open');
      return this;
    },
    next(op, accept = () => true) {
      return new Promise((resolve, reject) => {
        const read = () => {
          const match = queue.findIndex(message => message.op === op && accept(message));
          if (match < 0) return;
          const [message] = queue.splice(match, 1);
          listeners.delete(read);
          clearTimeout(timer);
          resolve(message);
        };
        const timer = setTimeout(() => {
          listeners.delete(read);
          reject(new Error(`Timed out waiting for ${op}`));
        }, 6500);
        listeners.add(read);
        read();
      });
    },
    async close() {
      const closed = once(socket, 'close');
      socket.close();
      // The local close event can precede room cleanup on the server.
      await Promise.all([closed, serverClosed]);
    },
  };
}

async function fixture(t, hook) {
  const sockets = [];
  const httpServer = createServer();
  const configured = raceServer();
  configured[hook]({ httpServer });
  const serverEnds = new Map();
  httpServer.on('upgrade', (_, socket) => {
    serverEnds.set(socket.remotePort, new Promise(resolve => socket.once('close', resolve)));
  });
  httpServer.listen(0, '127.0.0.1');
  await once(httpServer, 'listening');
  t.after(async () => {
    for (const socket of sockets) socket.terminate();
    await new Promise(resolve => httpServer.close(resolve));
  });
  const authority = `127.0.0.1:${httpServer.address().port}`;
  return {
    open: () => client(`ws://${authority}/race`, sockets, { origin: `http://${authority}` }, serverEnds).ready(),
    wrongOrigin: () => client(`ws://${authority}/race`, sockets, { origin: 'https://example.com' }, serverEnds).ready(),
  };
}

test('development WebSocket manages lobbies and runs an authoritative race', async t => {
  const { open, wrongOrigin } = await fixture(t, 'configureServer');
  await assert.rejects(wrongOrigin, /403/);

  const original = await open();
  original.send({ op: 'create', type: { toString: null }, track: 'monza', laps: 1 });
  assert.match((await original.next('error')).message, /valid circuit/);
  const logo = '0123456'.repeat(146) + '01';
  original.send({ op: 'create', name: '<Fast>', livery: { base: '#a1b2c3', number: 27, sponsor: 'Team', logo },
    type: 'f1', track: 'monza', laps: 1 });
  const firstLobby = await original.next('lobby');
  assert.match(firstLobby.code, /^[A-Z2-9]{6}$/);
  assert.equal(firstLobby.id, firstLobby.host);
  assert.deepEqual(firstLobby.players[0], {
    id: firstLobby.host, name: 'Fast', livery: { base: '#a1b2c3', number: '27', sponsor: 'Team', logo },
  });

  const entrants = await Promise.all(Array.from({ length: 8 }, open));
  entrants[0].send({ op: 'join', code: '000000', name: 'Guest 1' });
  assert.match((await entrants[0].next('error')).message, /not found/);
  const riders = [];
  for (let i = 0; i < 7; i++) {
    entrants[i].send({ op: 'join', code: firstLobby.code.toLowerCase(), name: `Guest ${i + 1}` });
    const lobby = await entrants[i].next('lobby');
    assert.equal(lobby.players.length, i + 2);
    assert.equal(lobby.host, firstLobby.host);
    riders.push(lobby.id);
  }
  entrants[7].send({ op: 'join', code: firstLobby.code });
  assert.match((await entrants[7].next('error')).message, /full/);

  entrants[1].send({ op: 'start' });
  assert.match((await entrants[1].next('error')).message, /Only the room host/);
  await original.close();
  assert.equal((await entrants[0].next('lobby', msg => msg.host === riders[0])).players.length, 7);

  entrants[0].send({ op: 'start' });
  const start = await entrants[0].next('start');
  assert.deepEqual([start.track, start.type, start.laps, start.players.length], ['monza', 'f1', 1, 7]);
  const initial = await entrants[0].next('state');
  assert.equal(initial.time, -4);
  assert.equal(initial.ack, -1);
  assert.equal(initial.drivers.find(driver => driver.id === riders[0]).state.speed, 0);
  assert.ok(initial.drivers.every(driver => !Object.hasOwn(driver, 'livery')));
  entrants[7].send({ op: 'join', code: firstLobby.code });
  assert.match((await entrants[7].next('error')).message, /already started/);
  entrants[0].send({ op: 'start' });
  assert.match((await entrants[0].next('error')).message, /already started/);

  const countdown = await entrants[0].next('state', msg => msg.time > -.2);
  assert.ok(countdown.time < 0);
  entrants[0].send({ op: 'input', seq: 1, throttle: 7 });
  assert.match((await entrants[0].next('error')).message, /Invalid driving input/);
  entrants[0].send({ op: 'input', seq: 2, throttle: 1, steer: 0, shift: 1, auto: false, x: 900000, speed: 900000 });
  entrants[0].send({ op: 'input', seq: 1, throttle: 0, brake: 1, shift: 1, auto: false });
  const motion = await entrants[0].next('state', msg => msg.time > .8 && msg.ack === 2);
  const moved = motion.drivers.find(driver => driver.id === riders[0]);
  const stopped = motion.drivers.find(driver => driver.id === riders[1]);
  assert.ok(moved.state.speed > 2 && moved.state.speed < 20);
  assert.equal(moved.state.gear, 2);
  assert.ok(Math.abs(moved.state.x) < 9000);
  assert.equal(stopped.state.speed, 0);
  assert.equal((await entrants[1].next('state', msg => msg.time > .8)).ack, -1);

  await entrants[0].close();
  const departed = await entrants[1].next('state', msg => msg.drivers.length === 6);
  assert.ok(departed.drivers.every(driver => driver.id !== riders[0]));
  await Promise.all(entrants.slice(1, 7).map(entrant => entrant.close()));
  entrants[7].send({ op: 'join', code: firstLobby.code });
  assert.match((await entrants[7].next('error')).message, /not found/);
});

test('preview exposes the same race entry point', async t => {
  const { open } = await fixture(t, 'configurePreviewServer');
  const host = await open();
  const logo = '0123456'.repeat(146) + '01';
  host.send({ op: 'create', type: 'gt3', track: 'interlagos', laps: 3, livery: {
    textColor: '#112233', numberColor: '#A1B2C3', tireColor: '#ffe400',
    numberStyle: 'outline', partner: 'A Very Long Partner Label', tyreBrand: 'Competition',
    badge: '<APEX>', logo,
  } });
  const lobby = await host.next('lobby');
  assert.equal(lobby.players.length, 1);
  assert.equal(lobby.type, 'gt3');
  assert.equal(lobby.track, 'interlagos');
  assert.deepEqual(lobby.players[0].livery, {
    textColor: '#112233', numberColor: '#A1B2C3', tireColor: '#ffe400',
    numberStyle: 'outline', partner: 'A Very Long Part', tyreBrand: 'Competitio', badge: 'APE', logo,
  });

  const guest = await open();
  guest.send({ op: 'join', code: lobby.code, livery: {
    sponsor: '', partner: '', tyreBrand: '', number: '',
    numberStyle: 'plain', textColor: '#112233\n', tireColor: '#AB12', logo: logo + '\n',
  } });
  const joined = await guest.next('lobby');
  assert.deepEqual(joined.players[1].livery, { sponsor: '', partner: '', tyreBrand: '', number: '' });
  host.send({ op: 'start' });
  assert.equal((await host.next('start')).players[0].livery.logo, logo);
});
