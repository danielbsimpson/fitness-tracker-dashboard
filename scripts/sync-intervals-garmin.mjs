import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import {
  formatAggregateSyncLog,
  runScheduledWellnessSync,
} from './lib/intervalsSyncCore.mjs';

const apiKey = process.env.INTERVALS_API_KEY?.trim();
const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
const uid = process.env.FIREBASE_USER_UID?.trim();
const modeEnv = process.env.SYNC_MODE?.trim();
const dryRun = process.argv.includes('--dry-run');

if (!apiKey || !serviceAccountJson || !uid) {
  console.error(
    'Missing required environment variables: INTERVALS_API_KEY, FIREBASE_SERVICE_ACCOUNT_JSON, FIREBASE_USER_UID.'
  );
  process.exit(1);
}

const modeOverride =
  modeEnv === 'fill-empty' || modeEnv === 'overwrite-biometrics'
    ? modeEnv
    : undefined;

let serviceAccount;
try {
  serviceAccount = JSON.parse(serviceAccountJson);
} catch {
  console.error('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.');
  process.exit(1);
}

initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

try {
  const result = await runScheduledWellnessSync({
    db,
    uid,
    apiKey,
    modeOverride,
    dryRun,
  });
  console.log(formatAggregateSyncLog(result));
  if (result.status === 'error') {
    process.exit(1);
  }
} catch {
  console.error('Sync complete (status=error): unexpected error during wellness sync.');
  process.exit(1);
}
