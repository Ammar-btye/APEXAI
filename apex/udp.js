import { pathToFileURL } from "node:url";
import { createSocket } from 'node:dgram';
import { networkInterfaces } from 'node:os';

// EA Data Output from F1 25 v3, packed little-endian Car Telemetry.
export function decode(packet) {
  if (packet.length !== 1352 || packet.readUInt16LE() !== 2025 ||
      packet[2] !== 25 || packet[5] !== 1 || packet[6] !== 6 || packet[27] >= 22) return null;
  const player = packet[27];
  const offset = 29 + 60 * player;
  const throttle = packet.readFloatLE(offset + 2);
  const steering = packet.readFloatLE(offset + 6);
  const brake = packet.readFloatLE(offset + 10);
  const gear = packet.readInt8(offset + 15);
  if (!(throttle >= 0 && throttle <= 1 && brake >= 0 && brake <= 1 &&
        Math.abs(steering) <= 1 && gear >= -1 && gear <= 8)) return null;
  return {
    session: packet.readBigUInt64LE(7).toString(), player, frame: packet.readUInt32LE(23),
    speedKph: packet.readUInt16LE(offset), throttle, steering, brake, gear,
    rpm: packet.readUInt16LE(offset + 16),
  };
}

export function listen(port = 20777, report = console.log) {
  const socket = createSocket('udp4');
  let last, seenAt, count = 0, stale = 0;
  socket.on('message', packet => {
    const sample = decode(packet);
    if (!sample) return;
    if (last?.session === sample.session && sample.frame <= last.frame) {
      stale++;
      return;
    }
    last = sample;
    seenAt = performance.now();
    count++;
  });
  const timer = setInterval(() => {
    if (last && performance.now() - seenAt >= 2000) {
      report('Signal lost. Listening for telemetry.');
      last = undefined;
    } else if (count) report({ ...last, samplesThisInterval: count, stale });
    count = stale = 0;
  }, 1000);
  socket.on('close', () => clearInterval(timer));
  socket.on('error', error => {
    console.error(error.message);
    socket.close();
    process.exitCode = 1;
  });
  socket.bind(port);
  return socket;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const socket = listen();
  socket.on('listening', () => {
    const addresses = Object.values(networkInterfaces()).flat()
      .filter(a => !a.internal && a.family === 'IPv4').map(a => a.address);
    console.log('Waiting for F1 25 UDP on port 20777. Local IPv4 candidates:', addresses);
  });
}
