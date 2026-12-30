import { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@apollo/server/express4';
import { ApolloServerPluginDrainHttpServer } from '@apollo/server/plugin/drainHttpServer';
import cors from 'cors';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import { config } from './config/env.js';
import { resolvers } from './graphql/resolvers.js';
import { typeDefs } from './graphql/typeDefs.js';
import { ensureIssTimeSeriesCollection } from './models/IssPosition.js';
import { startSchedulers } from './services/ingestion/scheduler.js';

const DEFAULT_CORS_ORIGINS = [
  'https://client-nine-chi-bzjfclbq4e.vercel.app',
  'https://client-ultron10.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

function buildAllowedOrigins() {
  const raw = process.env.CORS_ORIGINS;
  if (!raw || !raw.trim()) {
    return new Set(DEFAULT_CORS_ORIGINS);
  }
  const parsed = raw
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return new Set(parsed.length > 0 ? parsed : DEFAULT_CORS_ORIGINS);
}

export async function createServer() {
  await mongoose.connect(config.mongoUri);
  const tsInfo = await ensureIssTimeSeriesCollection(config.issTtlSeconds);
  let mongoHost = 'MongoDB';
  try {
    mongoHost = new URL(config.mongoUri).host || 'MongoDB';
  } catch {
    mongoHost = 'MongoDB';
  }
  console.log(
    `[MongoDB] Connected (${mongoHost}); iss_positions=${tsInfo.type}, TTL=${tsInfo.expireAfterSeconds}s`
  );

  const app = express();
  const httpServer = http.createServer(app);

  const apolloServer = new ApolloServer({
    typeDefs,
    resolvers,
    plugins: [ApolloServerPluginDrainHttpServer({ httpServer })],
  });

  await apolloServer.start();

  const allowedOrigins = buildAllowedOrigins();
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (allowedOrigins.has(origin)) return callback(null, true);
        return callback(null, false);
      },
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Apollo-Require-Preflight'],
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({
      ok: mongoose.connection.readyState === 1,
      service: 'zenith-server',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/graphql', expressMiddleware(apolloServer));

  const stopSchedulers = startSchedulers();

  await new Promise((resolve) => httpServer.listen({ port: config.port }, resolve));
  console.log(`[Zenith Server] GraphQL ready at http://localhost:${config.port}/graphql`);

  const shutdown = async () => {
    stopSchedulers();
    await apolloServer.stop();
    await mongoose.disconnect();
    httpServer.close();
  };

  return { app, httpServer, apolloServer, shutdown };
}

const isEntrypoint =
  Boolean(process.argv[1]) &&
  import.meta.url.toLowerCase() === pathToFileURL(path.resolve(process.argv[1])).href.toLowerCase();

if (isEntrypoint) {
  createServer()
    .then(({ shutdown }) => {
      let shuttingDown = false;
      const handleSignal = async (signal) => {
        if (shuttingDown) return;
        shuttingDown = true;
        console.log(`[Zenith Server] Received ${signal}, shutting down gracefully...`);
        try {
          await shutdown();
          process.exit(0);
        } catch (err) {
          console.error('[Zenith Server] Error during shutdown:', err);
          process.exit(1);
        }
      };

      process.on('SIGINT', () => {
        void handleSignal('SIGINT');
      });
      process.on('SIGTERM', () => {
        void handleSignal('SIGTERM');
      });
    })
    .catch((err) => {
      console.error('[Zenith Server] Fatal startup error:', err);
      process.exit(1);
    });
}
