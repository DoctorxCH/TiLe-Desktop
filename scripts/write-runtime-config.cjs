const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const envPath = path.join(root, '.env');

const fileEnv = {};
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    let v = line.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    fileEnv[k] = v;
  }
}

const pick = (key) => (process.env[key] || fileEnv[key] || '').trim();

const runtimeConfig = {
  firebaseApiKey: pick('FIREBASE_API_KEY'),
  googleOAuthClientId: pick('GOOGLE_OAUTH_CLIENT_ID'),
  googleOAuthClientSecret: pick('GOOGLE_OAUTH_CLIENT_SECRET'),
};

const outDir = path.join(root, 'dist-electron', 'electron');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(
  path.join(outDir, 'runtimeConfig.json'),
  JSON.stringify(runtimeConfig, null, 2) + '\n',
  'utf8'
);

console.log(
  `[write-runtime-config] firebaseApiKey=${Boolean(runtimeConfig.firebaseApiKey)}, googleOAuth=${Boolean(runtimeConfig.googleOAuthClientId)}`
);
