import { networkInterfaces } from 'node:os';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';

const require = createRequire(import.meta.url);
const interfaces = networkInterfaces();
const preferred = ['en0', 'en1', 'Wi-Fi', 'wlan0', 'Ethernet'];
const names = [...preferred, ...Object.keys(interfaces).filter(name =>
  !preferred.includes(name) && !/^(lo|utun|tun|tap|docker|veth|br-|vbox|vmnet)/i.test(name)
)];
const host = names.flatMap(name => interfaces[name] ?? [])
  .find(address => (address.family === 'IPv4' || address.family === 4) && !address.internal && !address.address.startsWith('169.254.'))?.address;

const env = { ...process.env };
if (host && !env.EXPO_PUBLIC_DEV_HOST) env.EXPO_PUBLIC_DEV_HOST = host;
if (host) console.log('Mobile development host: ' + host);
else console.warn('No local network address found. Phone access may require EXPO_PUBLIC_API_URL.');

const child = spawn(process.execPath, [require.resolve('expo/bin/cli'), 'start', ...process.argv.slice(2)], {
  stdio: 'inherit', env,
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 0; });
