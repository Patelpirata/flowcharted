// Starts the app on a free port with its own data folder.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
export const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'flowcharted-'));
export async function start(dir = folder()) {
  const child = spawn(process.execPath, ['server.js'], { cwd: new URL('..', import.meta.url), env: { ...process.env, PORT: '0', DATA_DIR: dir } });
  child.stderr.resume();
  const port = await new Promise((ok, no) => { child.stdout.once('data', d => ok(String(d).match(/port (\d+)/)[1])); child.once('exit', () => no(new Error('The server did not start'))) });
  const url = `http://localhost:${port}`;
  const call = async (method, p, body, headers = {}) => {
    const r = await fetch(`${url}/api/${p}`, { method, headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), ...headers }, body: typeof body === 'string' ? body : body && JSON.stringify(body) });
    const text = await r.text(); return { status: r.status, body: text ? JSON.parse(text) : null };
  };
  return { url, dir, call, stop: () => new Promise(ok => { child.once('exit', ok); child.kill() }) };
}
