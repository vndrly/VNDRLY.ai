/** Add only the approved YouTube player origins; preserve all other live nginx settings. */
import { Client } from 'ssh2';
import { loadVpsSshConfig } from './ssh-vps-config.mjs';
const apply = process.argv.includes('--apply');
const connection = new Client();
const exec = command => new Promise((resolve, reject) => connection.exec(command, (error, stream) => {
  if (error) return reject(error);
  let stdout = '', stderr = '';
  stream.on('data', data => stdout += data);
  stream.stderr.on('data', data => stderr += data);
  stream.on('close', code => code === 0 ? resolve(stdout) : reject(new Error(stderr || `Remote command failed (${code})`)));
}));
const program = `import pathlib, shutil, subprocess
p=pathlib.Path('/etc/nginx/sites-enabled/vndrly.ai').resolve(strict=True)
if not str(p).startswith('/etc/nginx/'): raise RuntimeError('Unexpected nginx target')
old=p.read_text()
before="script-src 'self';"
after="script-src 'self' https://www.youtube.com https://s.ytimg.com; frame-src 'self' https://www.youtube-nocookie.com;"
if after in old and before not in old:
 print('Approved YouTube policy already present')
elif before not in old:
 raise RuntimeError('Expected script-src boundary not found; refusing to rewrite policy')
else:
 count=old.count(before)
 if count < 1 or count > 3: raise RuntimeError('Unexpected policy count')
 print('Matched nginx policies:', count)
 if ${apply ? 'True' : 'False'}:
  backup=p.with_name(p.name+'.before-sitecom-cameras')
  if not backup.exists(): shutil.copy2(p,backup)
  p.write_text(old.replace(before,after))
  check=subprocess.run(['nginx','-t'],capture_output=True,text=True)
  if check.returncode:
   p.write_text(old)
   raise RuntimeError(check.stderr)
  subprocess.run(['systemctl','reload','nginx'],check=True)
  print('nginx validated and reloaded with approved player origins')
 else: print('Dry run; no configuration changed')
`;
connection.on('ready', async () => {
  try {
    // Base64 carries program bytes, never interpolated configuration or credentials.
    const encoded = Buffer.from(program).toString('base64');
    console.log(await exec(`printf '%s' '${encoded}' | base64 -d | sudo python3 -`));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
  finally { connection.end(); }
});
connection.on('error', error => { console.error(error.message); process.exitCode = 1; });
connection.connect(loadVpsSshConfig());
