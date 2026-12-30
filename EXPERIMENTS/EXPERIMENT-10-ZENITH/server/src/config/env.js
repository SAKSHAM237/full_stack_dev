import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const config = {
  port: Number(process.env.PORT) || 4000,
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/zenith',
  nasaApiKey: process.env.NASA_API_KEY || 'DEMO_KEY',
  issTtlSeconds: Math.max(60, Number(process.env.ISS_TTL_SECONDS) || 86400),
  issPollCron: process.env.ISS_POLL_CRON || '*/25 * * * * *',
  nasaRefreshCron: process.env.NASA_REFRESH_CRON || '0 */6 * * *',
};
