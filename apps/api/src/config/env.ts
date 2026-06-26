import dotenv from 'dotenv';
dotenv.config();
export const env = { port: Number(process.env.PORT ?? 4000), webUrl: process.env.WEB_URL ?? 'http://localhost:5173', mongoUri: process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/cardworld', jwtSecret: process.env.JWT_SECRET ?? 'dev-secret', discordClientId: process.env.DISCORD_CLIENT_ID ?? '', discordClientSecret: process.env.DISCORD_CLIENT_SECRET ?? '', discordRedirectUri: process.env.DISCORD_REDIRECT_URI ?? 'http://localhost:4000/auth/discord/callback' };
