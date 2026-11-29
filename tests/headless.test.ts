/**
 * The headless runner, tested as the real process it is: created, stopped,
 * interrupted and resumed, and compared with an uninterrupted universe.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, Universe, type Snapshot } from '../src/engine';
import { violations } from './helpers';

const root = resolve(__dirname, '..');
const script = join(root, 'scripts', 'headless.ts');
const dir = mkdtempSync(join(tmpdir(), 'genesis-headless-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const create = ['--seed', 'headless-test', '--size', '16', '--energy', '200', '--primordial', '7', '--mutation', '0.03'];
const config = { ...DEFAULT_CONFIG, seed: 'headless-test', size: 16, energyPerCell: 200, primordialCount: 7, mutationRate: 0.03 };

function run(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync(process.execPath, ['--import', 'tsx', script, ...args], { cwd: root, encoding: 'utf8', timeout: 30000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

function reference(tick: number): string {
  const u = Universe.create(config);
  while (u.tick < tick) u.step();
  return JSON.stringify(u.snapshot());
}

describe('scripts/headless.ts', () => {
  it('creates a universe, stops, resumes, and ends where an uninterrupted universe ends', () => {
    const file = join(dir, 'nested', 'u1.json');
    const first = run(['--file', file, ...create, '--cycles', '300']);
    expect(first.stderr).toBe('');
    expect(first.status).toBe(0);
    expect(first.stdout).toContain('created');
    expect(first.stdout).toMatch(/cycle=300 population=\d+ species=\d+ cycles\/s=\d+ energy=conserved/);
    // The file is exactly Universe.snapshot() of the same universe run in-process.
    expect(readFileSync(file, 'utf8')).toBe(reference(300));

    const second = run(['--file', file, '--cycles', '300']);
    expect(second.status).toBe(0);
    expect(second.stdout).toContain('resumed');
    expect(readFileSync(file, 'utf8')).toBe(reference(600));

    const third = run(['--file', file, '--until', '750', '--quiet']);
    expect(third.status).toBe(0);
    expect(third.stdout).toBe('');
    expect(readFileSync(file, 'utf8')).toBe(reference(750));

    // The browser's way in: restore the file and carry on.
    const u = Universe.restore(JSON.parse(readFileSync(file, 'utf8')) as Snapshot);
    expect(violations(u)).toEqual([]);
    for (let i = 0; i < 50; i++) u.step();
    expect(JSON.stringify(u.snapshot())).toBe(reference(800));
    // No temporary files left behind.
    expect(readdirSync(join(dir, 'nested'))).toEqual(['u1.json']);
  }, 60000);

  it('ignores creation flags when resuming: initial conditions cannot be changed afterwards', () => {
    const file = join(dir, 'u2.json');
    expect(run(['--file', file, ...create, '--cycles', '50', '--quiet']).status).toBe(0);
    const again = run(['--file', file, '--seed', 'something-else', '--size', '32', '--mutation', '0.5', '--cycles', '50']);
    expect(again.status).toBe(0);
    expect(again.stderr).toContain('ignoring --seed, --size, --mutation');
    expect(readFileSync(file, 'utf8')).toBe(reference(100));
  }, 60000);

  it('saves on SIGINT and on SIGTERM, and the interrupted universe resumes exactly', async () => {
    for (const signal of ['SIGINT', 'SIGTERM'] as const) {
      const file = join(dir, `u-${signal}.json`);
      const child = spawn(process.execPath, ['--import', 'tsx', script, '--file', file, ...create, '--tps', '400', '--save-every', '0.2'], { cwd: root });
      let out = '';
      child.stdout.on('data', (d) => (out += String(d)));
      const exited = new Promise<number | null>((done) => child.on('exit', (code) => done(code)));
      // Wait until it has demonstrably been running and saving, then interrupt it.
      const deadline = Date.now() + 20000;
      while (!/cycle=\d+ population/.test(out) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
      expect(out).toMatch(/cycle=\d+ population/);
      child.kill(signal);
      expect(await exited).toBe(0);
      expect(out).toContain(`stopped by ${signal}`);

      const text = readFileSync(file, 'utf8');
      const s = JSON.parse(text) as Snapshot;
      expect(s.tick).toBeGreaterThan(0);
      // Throttled to 400 cycles/s, it cannot have run away.
      expect(s.tick).toBeLessThan(400 * 25);
      // Wherever it was stopped, it is the universe an uninterrupted run has at that cycle.
      expect(text).toBe(reference(s.tick));
      expect(out).toContain(`at cycle ${s.tick} `);

      expect(run(['--file', file, '--cycles', '200', '--quiet']).status).toBe(0);
      expect(readFileSync(file, 'utf8')).toBe(reference(s.tick + 200));
      expect(existsSync(`${file}.${child.pid}.tmp`)).toBe(false);
    }
  }, 90000);

  it('honours --tps', () => {
    const file = join(dir, 'u3.json');
    const t0 = Date.now();
    const r = run(['--file', file, ...create, '--tps', '100', '--cycles', '150']);
    const elapsed = Date.now() - t0;
    expect(r.status).toBe(0);
    expect(elapsed).toBeGreaterThan(1300);
    expect(readFileSync(file, 'utf8')).toBe(reference(150));
  }, 60000);

  it('refuses to overwrite a file it cannot read, and rejects bad arguments', () => {
    const file = join(dir, 'broken.json');
    writeFileSync(file, '{"version":1,"cells":[1,2');
    const r = run(['--file', file, '--cycles', '10']);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('refusing to overwrite');
    expect(readFileSync(file, 'utf8')).toBe('{"version":1,"cells":[1,2');

    const notUniverse = join(dir, 'other.json');
    writeFileSync(notUniverse, '{"hello":"world"}');
    expect(run(['--file', notUniverse, '--cycles', '10']).status).toBe(2);
    expect(readFileSync(notUniverse, 'utf8')).toBe('{"hello":"world"}');

    expect(run(['--cycles', '10']).status).toBe(2);
    expect(run(['--file', join(dir, 'x.json'), '--size', 'big']).status).toBe(2);
    expect(run(['--file', join(dir, 'x.json'), '--bogus', '1']).status).toBe(2);
    expect(existsSync(join(dir, 'x.json'))).toBe(false);
  }, 60000);
});
