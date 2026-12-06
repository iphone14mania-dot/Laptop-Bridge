#!/usr/bin/env node
// FreeMilk laptop server — MCP over HTTP + file server, zero dependencies.
// Node 18+. Run:  node laptop-server.mjs
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';

const PORT = Number(process.env.PORT || 8787);
const TOKEN = process.env.TS_TOKEN || crypto.randomBytes(16).toString('hex');
const ROOT = process.env.TS_ROOT || path.join(os.homedir(), 'freemilk-work');
fs.mkdirSync(ROOT, { recursive: true });

const MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav', '.json': 'application/json', '.html': 'text/html',
  '.mjs': 'text/javascript', '.js': 'text/javascript', '.md': 'text/plain', '.txt': 'text/plain',
};

// ---- helpers -------------------------------------------------------------
function safeJoin(rel) {
  const p = path.resolve(ROOT, rel);
  if (p !== ROOT && !p.startsWith(ROOT + path.sep)) throw new Error('path escapes work root');
  return p;
}
function checkAuth(req, url) {
  const h = req.headers.authorization || '';
  const q = url.searchParams.get('key') || '';
  return h === `Bearer ${TOKEN}` || q === TOKEN;
}
function run(cmd, timeoutMs) {
  return new Promise((resolve) => {
    const child = spawn(cmd, { shell: true, cwd: ROOT, env: { ...process.env } });
    let out = '', err = '';
    const BUDGET = 60000;
    const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, timeoutMs);
    child.stdout.on('data', (d) => { if (out.length < BUDGET) out += d; });
    child.stderr.on('data', (d) => { if (err.length < BUDGET) err += d; });
    child.on('error', (e) => { clearTimeout(timer); resolve({ exit: 127, stdout: out, stderr: err + String(e) }); });
    child.on('close', (exit) => { clearTimeout(timer); resolve({ exit, stdout: out, stderr: err }); });
  });
}

// ---- MCP tools -----------------------------------------------------------
const TOOLS = [
  {
    name: 'run_command',
    description: 'Run a shell command in the work folder on this laptop. Use for npm, ffmpeg, node, etc.',
    inputSchema: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'The shell command to run' },
        timeout_s: { type: 'number', description: 'Timeout in seconds, default 600' },
      },
      required: ['command'],
    },
    async run(args) {
      const { exit, stdout, stderr } = await run(args.command, (args.timeout_s || 600) * 1000);
      return { content: [{ type: 'text', text: `exit=${exit}\n--- stdout ---\n${stdout}\n--- stderr ---\n${stderr}` }] };
    },
  },
  {
    name: 'write_file',
    description: 'Write or overwrite a file inside the work folder (folders are created as needed).',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        content: { type: 'string', description: 'File content. For binary files send base64 and set encoding to base64.' },
        encoding: { type: 'string', enum: ['utf8', 'base64'] },
      },
      required: ['path', 'content'],
    },
    async run(args) {
      const p = safeJoin(args.path);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, args.content, args.encoding === 'base64' ? 'base64' : 'utf8');
      return { content: [{ type: 'text', text: `wrote ${args.path} (${fs.statSync(p).size} bytes)` }] };
    },
  },
  {
    name: 'read_file',
    description: 'Read a file from the work folder. Text comes back as utf8; anything else as base64.',
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string' } },
      required: ['path'],
    },
    async run(args) {
      const p = safeJoin(args.path);
      const buf = fs.readFileSync(p);
      let isText = true;
      for (const b of buf.subarray(0, 2000)) if (b === 0) { isText = false; break; }
      if (isText) return { content: [{ type: 'text', text: buf.toString('utf8') }] };
      return { content: [{ type: 'text', text: `binary ${buf.length} bytes, base64 follows\n${buf.toString('base64')}` }] };
    },
  },
  {
    name: 'list_files',
    description: 'List files in the work folder (recursive).',
    inputSchema: { type: 'object', properties: { path: { type: 'string' } } },
    async run(args) {
      const base = safeJoin(args.path || '.');
      const files = [];
      (function walk(dir, rel) {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          if (e.name === 'node_modules' || e.name.startsWith('.git')) continue;
          const r = rel ? rel + '/' + e.name : e.name;
          if (e.isDirectory()) walk(path.join(dir, e.name), r);
          else files.push(`${r} (${fs.statSync(path.join(dir, e.name)).size} bytes)`);
        }
      })(base, args.path || '.');
      return { content: [{ type: 'text', text: files.join('\n') || '(empty)' }] };
    },
  },
];

// ---- MCP JSON-RPC over HTTP ----------------------------------------------
async function mcp(body) {
  const { id, method, params } = body || {};
  if (method === 'initialize') {
    return {
      jsonrpc: '2.0', id,
      result: {
        protocolVersion: '2025-03-26',
        capabilities: { tools: {} },
        serverInfo: { name: 'freemilk-laptop', version: '1.0' },
      },
    };
  }
  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: TOOLS.map(({ run, ...t }) => t) } };
  }
  if (method === 'tools/call') {
    const tool = TOOLS.find((t) => t.name === params?.name);
    if (!tool) return { jsonrpc: '2.0', id, error: { code: -32602, message: `no tool ${params?.name}` } };
    try {
      const result = await tool.run(params.arguments || {});
      return { jsonrpc: '2.0', id, result };
    } catch (e) {
      return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: `ERROR: ${e.message}` }], isError: true } };
    }
  }
  if (method?.startsWith('notifications/')) return null; // 202, no body
  return { jsonrpc: '2.0', id, error: { code: -32601, message: `method not found: ${method}` } };
}

// ---- HTTP server ---------------------------------------------------------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (!checkAuth(req, url)) {
      res.writeHead(401, { 'content-type': 'text/plain' });
      return res.end('unauthorized');
    }
    if (req.method === 'POST' && url.pathname === '/mcp') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      const reply = await mcp(body);
      if (reply === null) { res.writeHead(202); return res.end(); }
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(reply));
    }
    if (req.method === 'GET' && url.pathname.startsWith('/files/')) {
      const p = safeJoin(decodeURIComponent(url.pathname.slice('/files/'.length)));
      if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) {
        res.writeHead(404, { 'content-type': 'text/plain' });
        return res.end('not found');
      }
      res.writeHead(200, {
        'content-type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream',
        'cache-control': 'no-store',
      });
      return fs.createReadStream(p).pipe(res);
    }
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      return res.end(`freemilk laptop server is running\nwork folder: ${ROOT}\n`);
    }
    res.writeHead(404); res.end();
  } catch (e) {
    res.writeHead(400, { 'content-type': 'text/plain' });
    res.end(String(e.message || e));
  }
});

server.listen(PORT, () => {
  console.log('');
  console.log('  FreeMilk laptop server is running.');
  console.log(`  Work folder : ${ROOT}`);
  console.log(`  Token       : ${TOKEN}`);
  console.log('');
  console.log('  Now exposing it through Tailscale Funnel…');
  console.log('  (Keep this window open. Press Ctrl+C to stop.)');
  console.log('');
});

// ---- Tailscale Funnel ----------------------------------------------------
const TS = process.env.TS_BIN
  || (fs.existsSync('/Applications/Tailscale.app/Contents/MacOS/Tailscale')
    ? '/Applications/Tailscale.app/Contents/MacOS/Tailscale'
    : 'tailscale');

setTimeout(() => {
  // Clear any previous funnel on this port, then publish it.
  run(`${TS} funnel --bg ${PORT}`, 30000).then((r) => {
    console.log(r.stdout);
    console.log(r.stderr);
    console.log('');
    console.log('  ^ Look for the https://…ts.net URL above and send it to FreeMilk.');
    console.log(`  Send the token too: ${TOKEN}`);
    console.log('  If it failed: open the Tailscale app, make sure you are signed in,');
    console.log('  and run this script again.');
    console.log("  If it says 'tailscale' is not recognized (Windows), add");
    console.log('  C:\\Program Files\\Tailscale to PATH or reinstall Tailscale.');
  });
}, 1500);
