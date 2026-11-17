import { spawn } from 'node:child_process';

const children = [];

function run(command, args, name) {
  const child = spawn(command, args, {
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, FORCE_COLOR: '1' },
  });
  child.on('exit', (code) => {
    console.log(`[${name}] exited with ${code}`);
    shutdown();
  });
  children.push(child);
}

function shutdown() {
  for (const child of children) {
    if (!child.killed) child.kill();
  }
  process.exit(0);
}

run('npx', ['tsx', 'watch', 'src/server/index.ts'], 'server');
run('npx', ['vite'], 'web');

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
