import { Router } from 'express';
import jwt from 'jsonwebtoken';
import axios from 'axios';
import { env } from '../config/env.js';

export const authRouter = Router();
function signToken(user: { userId: string; displayName: string }) { return jwt.sign(user, env.jwtSecret, { expiresIn: '30d' }); }

authRouter.get('/dev', (req, res) => { const userId = String(req.query.userId ?? 'dev-user'); const displayName = String(req.query.displayName ?? `Dev ${userId}`); res.json({ token: signToken({ userId, displayName }) }); });

authRouter.get('/discord/start', (_req, res) => {
  if (!env.discordClientId) { res.redirect(`${env.webUrl}?token=${signToken({ userId: 'dev-discord', displayName: 'Dev Discord' })}`); return; }
  const params = new URLSearchParams({ client_id: env.discordClientId, redirect_uri: env.discordRedirectUri, response_type: 'code', scope: 'identify' });
  res.redirect(`https://discord.com/oauth2/authorize?${params.toString()}`);
});

authRouter.get('/discord/callback', async (req, res, next) => {
  try {
    const code = String(req.query.code ?? '');
    const tokenRes = await axios.post('https://discord.com/api/oauth2/token', new URLSearchParams({ client_id: env.discordClientId, client_secret: env.discordClientSecret, grant_type: 'authorization_code', code, redirect_uri: env.discordRedirectUri }), { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    const accessToken = tokenRes.data.access_token;
    const me = await axios.get('https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${accessToken}` } });
    const userId = String(me.data.id); const displayName = String(me.data.global_name ?? me.data.username ?? `Player ${userId.slice(-4)}`);
    res.redirect(`${env.webUrl}?token=${encodeURIComponent(signToken({ userId, displayName }))}`);
  } catch (err) { next(err); }
});
