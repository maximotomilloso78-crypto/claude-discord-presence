// Minimal Discord RPC client over the local IPC socket (no dependencies).
// Protocol: each frame is [opcode: int32 LE][length: int32 LE][JSON payload].

const net = require('net');
const path = require('path');
const crypto = require('crypto');

const OP = { HANDSHAKE: 0, FRAME: 1, CLOSE: 2, PING: 3, PONG: 4 };

function socketPath(i) {
  if (process.platform === 'win32') return `\\\\?\\pipe\\discord-ipc-${i}`;
  const base =
    process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || process.env.TMP || process.env.TEMP || '/tmp';
  return path.join(base.replace(/\/$/, ''), `discord-ipc-${i}`);
}

function encode(op, data) {
  const json = Buffer.from(JSON.stringify(data), 'utf8');
  const header = Buffer.alloc(8);
  header.writeInt32LE(op, 0);
  header.writeInt32LE(json.length, 4);
  return Buffer.concat([header, json]);
}

function tryConnect(i) {
  return new Promise((resolve, reject) => {
    const sock = net.createConnection(socketPath(i));
    sock.once('connect', () => resolve(sock));
    sock.once('error', reject);
  });
}

class DiscordIPC {
  constructor(clientId) {
    this.clientId = clientId;
    this.sock = null;
    this.buffer = Buffer.alloc(0);
    this.ready = false;
    this.onClose = null;
  }

  async connect() {
    let lastErr;
    for (let i = 0; i < 10; i++) {
      try {
        this.sock = await tryConnect(i);
        break;
      } catch (err) {
        lastErr = err;
      }
    }
    if (!this.sock) throw lastErr || new Error('Discord is not running');

    this.sock.on('data', (chunk) => this._onData(chunk));
    this.sock.on('close', () => this._closed());
    this.sock.on('error', () => this._closed());

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Discord handshake timed out')), 10000);
      this._onReady = () => {
        clearTimeout(timer);
        resolve();
      };
      this._onFail = (msg) => {
        clearTimeout(timer);
        reject(new Error(msg));
      };
      this.sock.write(encode(OP.HANDSHAKE, { v: 1, client_id: this.clientId }));
    });
  }

  _onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= 8) {
      const op = this.buffer.readInt32LE(0);
      const len = this.buffer.readInt32LE(4);
      if (this.buffer.length < 8 + len) return;
      const body = this.buffer.subarray(8, 8 + len).toString('utf8');
      this.buffer = this.buffer.subarray(8 + len);
      let msg = {};
      try {
        msg = JSON.parse(body);
      } catch {}
      this._handle(op, msg);
    }
  }

  _handle(op, msg) {
    if (op === OP.PING) {
      this.sock.write(encode(OP.PONG, msg));
    } else if (op === OP.CLOSE) {
      if (this._onFail) this._onFail(msg.message || 'Discord closed the connection');
      this._closed();
    } else if (op === OP.FRAME) {
      if (msg.evt === 'READY') {
        this.ready = true;
        if (this._onReady) this._onReady();
      } else if (msg.evt === 'ERROR' && this._onFail) {
        this._onFail(msg.data && msg.data.message);
      }
    }
  }

  _closed() {
    if (!this.sock) return;
    this.sock.destroy();
    this.sock = null;
    this.ready = false;
    if (this.onClose) this.onClose();
  }

  setActivity(activity) {
    if (!this.ready) return;
    this.sock.write(
      encode(OP.FRAME, {
        cmd: 'SET_ACTIVITY',
        args: { pid: process.pid, activity: activity || undefined },
        nonce: crypto.randomUUID(),
      })
    );
  }

  close() {
    if (this.sock) this.sock.end();
  }
}

module.exports = { DiscordIPC };
