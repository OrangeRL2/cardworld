import express from 'express';
import cors from 'cors';
import http from 'http';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { authRouter } from './routes/auth.js';
import { gameRouter } from './routes/game.js';
import { setupSocket } from './socket/index.js';

await mongoose.connect(env.mongoUri);
const app = express();
app.use(cors({ origin: env.webUrl, credentials: true }));
app.use(express.json());
app.use('/auth', authRouter);
app.use('/game', gameRouter);
app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => { console.error(error); res.status(500).json({ error: 'Internal server error' }); });
const server = http.createServer(app); setupSocket(server);
server.listen(env.port, () => console.log(`API listening on http://localhost:${env.port}`));
