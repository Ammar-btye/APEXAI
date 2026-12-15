import { randomInt, randomUUID } from 'node:crypto';
import { WebSocket, WebSocketServer } from 'ws';
import { SPECS, TIME_STEP } from './src/physics.js';
import { advance, createSession } from './src/session.js';

const MAX_DRIVERS = 8;
const MAX_CONNECTIONS = 128;
const SNAPSHOT_STEPS = 6;
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TRACKS = new Set(['interlagos', 'monza']);
const TICK_MS = TIME_STEP * 1000;
const MAX_TICKS = 12;
const INPUT_TIMEOUT_MS = 1800;
const PATTERNS = new Set(['sweep', 'stripe', 'split', 'plain']);
const FINISHES = new Set(['gloss', 'metallic', 'matte']);
const NUMBER_STYLES = new Set(['sport', 'block', 'outline']);
const EMPTY_INPUT = Object.freeze({ throttle: 0, brake: 0, steer: 0, auto: true, shift: 0, reset: false });

function safeText(value, max) {
  if (typeof value !== 'string') return '';
  return [...value.replace(/[<>&"'\p{Cc}\p{Cf}]/gu, '').trim()].slice(0, max).join('');
}

function readLivery(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result = {};
  for (const key of ['base', 'secondary', 'accent', 'rims', 'helmet', 'textColor', 'numberColor', 'tireColor']) {
    const color = value[key];
    if (typeof color === 'string' && color.length === 7 && /^#[0-9a-f]{6}$/i.test(color)) result[key] = color;
  }
  if (PATTERNS.has(value.pattern)) result.pattern = value.pattern;
  if (FINISHES.has(value.finish)) result.finish = value.finish;
  if (NUMBER_STYLES.has(value.numberStyle)) result.numberStyle = value.numberStyle;
  if (typeof value.number === 'string' || typeof value.number === 'number') {
    const number = String(value.number);
    if (number.length <= 3 && !/\D/.test(number)) result.number = number;
  }
  for (const [key, length] of Object.entries({ sponsor: 16, partner: 16, tyreBrand: 10, badge: 3 })) {
    if (typeof value[key] !== 'string') continue;
    result[key] = safeText(value[key], length);
  }
  if (typeof value.logo === 'string' && value.logo.length === 1024 && /^[0-6]{1024}$/.test(value.logo)) {
    result.logo = value.logo;
  }
  return result;
}

function send(peer, message) {
  if (peer.socket.readyState !== WebSocket.OPEN) return;
  if (peer.socket.bufferedAmount > 1024 * 1024) {
    peer.socket.terminate();
    return;
  }
  peer.socket.send(JSON.stringify(message));
}

const error = (peer, message) => send(peer, { op: 'error', message });

function publicRoom(room) {
  return {
    code: room.code, host: room.host, track: room.track, type: room.type, laps: room.laps,
    players: Array.from(room.members.values(), peer => peer.profile),
  };
}

function broadcastLobby(room) {
  const lobby = { op: 'lobby', ...publicRoom(room) };
  for (const peer of room.members.values()) send(peer, { ...lobby, id: peer.id });
}

function broadcastState(room) {
  const { drivers, time } = room.session;
  const message = { op: 'state', drivers: drivers.map(({ livery, ...driver }) => driver), time };
  for (const peer of room.members.values()) {
    if (peer.socket.bufferedAmount < 128 * 1024) send(peer, { ...message, ack: peer.seq });
  }
}

function sameOrigin(request) {
  const source = request.headers.origin;
  if (source === undefined) return true;
  try {
    const origin = new URL(source);
    return (origin.protocol === 'http:' || origin.protocol === 'https:') &&
      origin.host === request.headers.host?.toLowerCase();
  } catch {
    return false;
  }
}

function readInput(message, auto) {
  const { throttle = 0, brake = 0, steer = 0, shift = 0, reset = false } = message;
  for (const [value, min, max] of [[throttle, 0, 1], [brake, 0, 1], [steer, -1, 1]]) {
    if (!Number.isFinite(value) || value < min || value > max) return null;
  }
  if (![-1, 0, 1].includes(shift) || typeof reset !== 'boolean' ||
      (message.auto !== undefined && typeof message.auto !== 'boolean')) return null;
  return { throttle, brake, steer, shift, reset, auto: message.auto ?? auto };
}

export function attachRaceServer(httpServer) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: false });
  const rooms = new Map();
  const peers = new Map();

  function inviteCode() {
    let code;
    do {
      code = Array.from({ length: 6 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('');
    } while (rooms.has(code));
    return code;
  }

  function joinRoom(peer, room, message) {
    peer.profile = { id: peer.id, name: safeText(message.name, 24) || 'Driver', livery: readLivery(message.livery) };
    peer.room = room;
    room.members.set(peer.id, peer);
    broadcastLobby(room);
  }

  function createRoom(peer, message) {
    if (peer.room) return error(peer, 'You are already in a room.');
    const { track, type, laps } = message;
    if (!TRACKS.has(track) || typeof type !== 'string' || !Object.hasOwn(SPECS, type) ||
        !Number.isInteger(laps) || laps < 1 || laps > 25) {
      return error(peer, 'Choose a valid circuit, car class, and lap count.');
    }
    const code = inviteCode();
    const room = { code, host: peer.id, track, type, laps, members: new Map(), session: null, steps: 0, finished: false };
    rooms.set(code, room);
    joinRoom(peer, room, message);
  }

  function joinExistingRoom(peer, message) {
    if (peer.room) return error(peer, 'You are already in a room.');
    const code = typeof message.code === 'string' ? message.code.trim().toUpperCase() : '';
    const room = rooms.get(code);
    if (!room) return error(peer, 'Room code not found.');
    if (room.session) return error(peer, 'This race has already started.');
    if (room.members.size >= MAX_DRIVERS) return error(peer, 'This room is full.');
    joinRoom(peer, room, message);
  }

  function startRace(peer) {
    const room = peer.room;
    if (!room || room.host !== peer.id) return error(peer, 'Only the room host can start the race.');
    if (room.session) return error(peer, 'This race has already started.');
    const { players, track, type, laps } = publicRoom(room);
    room.session = createSession({ track, type, laps }, players);
    for (const member of room.members.values()) send(member, { op: 'start', players, track, type, laps });
    broadcastState(room);
  }

  function receiveInput(peer, message) {
    if (!peer.room?.session || peer.room.finished || !Number.isSafeInteger(message.seq) || message.seq < 0) return;
    if (message.seq <= peer.seq) return;
    const input = readInput(message, peer.input.auto);
    if (!input) return error(peer, 'Invalid driving input.');
    peer.seq = message.seq;
    peer.lastInput = performance.now();
    peer.input = { ...input, shift: input.shift || peer.input.shift, reset: input.reset || peer.input.reset };
  }

  function leave(peer) {
    const room = peer.room;
    if (!room) return;
    peer.room = null;
    room.members.delete(peer.id);
    if (room.members.size === 0) {
      rooms.delete(room.code);
    } else if (room.session) {
      room.session.drivers = room.session.drivers.filter(driver => driver.id !== peer.id);
      broadcastState(room);
    } else {
      if (room.host === peer.id) room.host = room.members.keys().next().value;
      broadcastLobby(room);
    }
  }

  wss.on('connection', socket => {
    const peer = {
      id: randomUUID(), socket, room: null, seq: -1, input: EMPTY_INPUT,
      lastInput: -Infinity, alive: true, tokens: 120, lastMessage: performance.now(),
    };
    peers.set(socket, peer);
    socket.on('error', () => socket.terminate());
    socket.on('pong', () => { peer.alive = true; });
    socket.on('close', () => {
      peers.delete(socket);
      leave(peer);
    });
    socket.on('message', (data, binary) => {
      const now = performance.now();
      peer.tokens = Math.min(120, peer.tokens + (now - peer.lastMessage) * .24);
      peer.lastMessage = now;
      if (peer.tokens < 1) {
        socket.close(1008, 'Message rate exceeded');
        return;
      }
      peer.tokens -= 1;
      if (binary) {
        socket.close(1003, 'Expected JSON text');
        return;
      }

      let message;
      try {
        message = JSON.parse(data.toString());
      } catch {
        return error(peer, 'Invalid message.');
      }
      if (!message || typeof message !== 'object' || Array.isArray(message)) return error(peer, 'Invalid message.');
      switch (message.op) {
        case 'create': createRoom(peer, message); break;
        case 'join': joinExistingRoom(peer, message); break;
        case 'start': startRace(peer); break;
        case 'input': receiveInput(peer, message); break;
        default: error(peer, 'Unknown message.');
      }
    });
  });

  function upgrade(request, socket, head) {
    if (request.url?.split('?')[0] !== '/race') return;
    if (!sameOrigin(request)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    if (wss.clients.size >= MAX_CONNECTIONS) {
      socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
      return;
    }
    wss.handleUpgrade(request, socket, head, client => wss.emit('connection', client));
  }
  httpServer.on('upgrade', upgrade);

  let last = performance.now();
  let accumulator = 0;
  const tick = setInterval(() => {
    const now = performance.now();
    accumulator = Math.min(TICK_MS * MAX_TICKS, accumulator + now - last);
    last = now;
    const elapsedSteps = Math.floor(accumulator / TICK_MS);
    if (elapsedSteps === 0) return;
    accumulator -= elapsedSteps * TICK_MS;

    for (const room of rooms.values()) {
      if (!room.session || room.finished) continue;
      const inputs = {};
      for (const peer of room.members.values()) {
        inputs[peer.id] = now - peer.lastInput < INPUT_TIMEOUT_MS ? peer.input : { ...EMPTY_INPUT, auto: peer.input.auto };
      }
      let publish = false;
      for (let i = 0; i < elapsedSteps; i++) {
        advance(room.session, inputs);
        if (room.session.time >= 0) {
          for (const peer of room.members.values()) {
            if (peer.input.shift || peer.input.reset) {
              peer.input = { ...peer.input, shift: 0, reset: false };
              inputs[peer.id] = { ...inputs[peer.id], shift: 0, reset: false };
            }
          }
        }
        if (++room.steps >= SNAPSHOT_STEPS) {
          publish = true;
          room.steps = 0;
        }
        room.finished = room.session.drivers.every(driver => driver.finished);
        if (room.finished) break;
      }
      if (publish || room.finished) broadcastState(room);
    }
  }, Math.floor(TICK_MS));
  tick.unref();

  const heartbeat = setInterval(() => {
    for (const [socket, peer] of peers) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      if (!peer.alive) socket.terminate();
      else {
        peer.alive = false;
        socket.ping();
      }
    }
  }, 15000);
  heartbeat.unref();

  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    httpServer.off('upgrade', upgrade);
    httpServer.off('close', close);
    clearInterval(tick);
    clearInterval(heartbeat);
    rooms.clear();
    for (const [socket, peer] of peers) {
      peer.room = null;
      socket.terminate();
    }
    wss.close();
  }
  httpServer.on('close', close);
  return close;
}

export function raceServer() {
  function configure(server) {
    if (server.httpServer) attachRaceServer(server.httpServer);
  }
  return { name: 'apex-race-server', configureServer: configure, configurePreviewServer: configure };
}
