import cron from 'node-cron';
import { config } from '../../config/env.js';
import { NaturalEvent } from '../../models/NaturalEvent.js';
import { NearEarthObject } from '../../models/NearEarthObject.js';
import { ingestNaturalEvents } from './eonetIngestor.js';
import { pollIssPosition } from './issPoller.js';
import { ingestNearEarthObjects } from './neowsIngestor.js';
import { getIngestionMeta } from './utils.js';

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

async function needsInitialRefresh(source, Model) {
  const [count, meta] = await Promise.all([
    Model.estimatedDocumentCount(),
    getIngestionMeta(source),
  ]);
  if (count === 0) return true;
  if (!meta?.lastSuccessAt) return true;
  return Date.now() - new Date(meta.lastSuccessAt).getTime() >= SIX_HOURS_MS;
}

export function startSchedulers() {
  const tasks = [];

  if (!cron.validate(config.issPollCron)) {
    throw new Error(`Invalid ISS_POLL_CRON expression: ${config.issPollCron}`);
  }
  if (!cron.validate(config.nasaRefreshCron)) {
    throw new Error(`Invalid NASA_REFRESH_CRON expression: ${config.nasaRefreshCron}`);
  }

  // Poll ISS immediately on startup, then every 20-30s
  void pollIssPosition();
  tasks.push(
    cron.schedule(config.issPollCron, () => {
      void pollIssPosition();
    })
  );

  // Refresh NASA NeoWs & EONET on startup if cache is empty or >= 6 hours old
  void (async () => {
    const [needNeo, needEonet] = await Promise.all([
      needsInitialRefresh('neows', NearEarthObject),
      needsInitialRefresh('eonet', NaturalEvent),
    ]);
    await Promise.all([
      needNeo ? ingestNearEarthObjects() : Promise.resolve(),
      needEonet ? ingestNaturalEvents() : Promise.resolve(),
    ]);
  })();

  // Schedule 6-hour refreshes for NASA NeoWs and NASA EONET
  tasks.push(
    cron.schedule(config.nasaRefreshCron, () => {
      void ingestNearEarthObjects();
      void ingestNaturalEvents();
    })
  );

  console.log(
    `[Scheduler] Active — ISS poll (${config.issPollCron}), NASA NeoWs & EONET (${config.nasaRefreshCron})`
  );

  return () => {
    for (const task of tasks) {
      task.stop();
    }
  };
}
