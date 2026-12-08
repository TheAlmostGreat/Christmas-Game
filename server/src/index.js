import { createApp } from './app.js';

const allowedOrigins = (process.env.FRONTEND_ORIGINS ?? 'http://localhost:3000').split(',').map((origin) => origin.trim()).filter(Boolean);
const port = process.env.PORT ?? 3001;
createApp({ allowedOrigins }).listen(port, () => {
  console.log(`Lobby server listening on port ${port}`);
});
