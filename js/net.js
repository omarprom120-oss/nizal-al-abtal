// net.js — PeerJS rooms for online 1v1. Host-authoritative.
// Room code = 4 letters; peer id = 'omarboxing-' + code.
const PREFIX = 'omarboxing-v1-';

// ICE servers: Google STUN + free Open Relay TURN (needed when a player is
// behind a symmetric/carrier NAT, e.g. Egyptian mobile data).
const ICE = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' }
];

export function makeCode() {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 4; i++) s += abc[Math.floor(Math.random() * abc.length)];
  return s;
}

export function hostRoom(code, callbacks) {
  const peer = new Peer(PREFIX + code, { debug: 0, config: { iceServers: ICE } });
  const state = { peer, conn: null };
  peer.on('open', () => callbacks.onOpen && callbacks.onOpen(code));
  peer.on('connection', (conn) => {
    state.conn = conn;
    conn.on('open', () => callbacks.onGuestJoined && callbacks.onGuestJoined());
    conn.on('data', (d) => callbacks.onData && callbacks.onData(d));
    conn.on('close', () => callbacks.onClose && callbacks.onClose());
    conn.on('error', () => callbacks.onClose && callbacks.onClose());
  });
  peer.on('error', (e) => callbacks.onError && callbacks.onError(e));
  return state;
}

export function joinRoom(code, callbacks) {
  const peer = new Peer({ debug: 0, config: { iceServers: ICE } });
  const state = { peer, conn: null };
  peer.on('open', () => {
    const conn = peer.connect(PREFIX + code, { reliable: true });
    state.conn = conn;
    conn.on('open', () => callbacks.onConnected && callbacks.onConnected());
    conn.on('data', (d) => callbacks.onData && callbacks.onData(d));
    conn.on('close', () => callbacks.onClose && callbacks.onClose());
    conn.on('error', () => callbacks.onClose && callbacks.onClose());
  });
  peer.on('error', (e) => callbacks.onError && callbacks.onError(e));
  return state;
}

export function send(state, msg) {
  if (state.conn && state.conn.open) { try { state.conn.send(msg); } catch (e) {} }
}

export function destroy(state) {
  try { state.peer && state.peer.destroy(); } catch (e) {}
}
