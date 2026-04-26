// ============================================
// DOSTIHY & DANĚ: ŠEDÁ ZÓNA
// Server Entry Point
// ============================================

import { createServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import express from 'express';
import cors from 'cors';
import { setupSocketHandlers } from './socket/handler';
import { logger } from './utils/logger';

const PORT = process.env.PORT || 3001;
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

async function main() {
    // Create Express app
    const app = express();
    app.use(cors({ origin: '*', credentials: true })); // Allow all for Hamachi dev
    app.use(express.json());

    // Health check
    app.get('/health', (_req, res) => {
        res.json({ status: 'ok', timestamp: new Date().toISOString() });
    });

    // Create HTTP server
    const httpServer = createServer(app);

    // Create Socket.IO server
    const io = new SocketIOServer(httpServer, {
        cors: {
            origin: '*', // Allow all for Hamachi dev
            credentials: true,
        },
        pingTimeout: 60000,
        pingInterval: 25000,
    });

    // Setup socket handlers
    setupSocketHandlers(io);

    // Start server
    httpServer.listen(PORT, () => {
        logger.info(`🎲 Dostihy & Daně server running on port ${PORT}`);
        logger.info(`🔗 Accepting connections from ${CLIENT_URL}`);
    });

    // Graceful shutdown
    process.on('SIGTERM', () => {
        logger.info('SIGTERM received, shutting down...');
        httpServer.close(() => {
            logger.info('Server closed');
            process.exit(0);
        });
    });
}

main().catch((error) => {
    logger.error('Failed to start server:', error);
    process.exit(1);
});
