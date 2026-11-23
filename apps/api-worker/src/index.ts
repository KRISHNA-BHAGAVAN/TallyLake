import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { Env, HonoVariables } from './types';
import { getDatabase } from './db';
import { authRoutes } from './routes/auth.routes';
import { businessRoutes } from './routes/business.routes';
import { customerRoutes } from './routes/customer.routes';
import { ledgerRoutes } from './routes/ledger.routes';
import { paymentRoutes } from './routes/payment.routes';
import { invoiceRoutes } from './routes/invoice.routes';
import { inventoryRoutes } from './routes/inventory.routes';
import { syncRoutes } from './routes/sync.routes';
import { attachmentRoutes } from './routes/attachment.routes';
import { CloudflareR2Storage, MemoryFileStorage } from './services/storage/file-storage';

const app = new Hono<{ Bindings: Env; Variables: HonoVariables }>();

// Enable CORS for mobile application clients
app.use('*', cors());

// Attach database, repositories & storage to request context
app.use('*', async (c, next) => {
  const { db, repos } = getDatabase(c.env);
  const storage = c.env.ATTACHMENTS_BUCKET
    ? new CloudflareR2Storage(c.env.ATTACHMENTS_BUCKET)
    : new MemoryFileStorage();
  c.set('db', db);
  c.set('repos', repos);
  c.set('storage', storage);
  c.set('storageAvailable', Boolean(c.env.ATTACHMENTS_BUCKET));
  await next();
});

// Health check endpoint
app.get('/api/health', (c) => {
  return c.json({
    status: 'ok',
    service: 'tally-lake-api',
    version: '0.1.0',
    timestamp: new Date().toISOString(),
  });
});

// Mount module routes
app.route('/api/auth', authRoutes);
app.route('/api/business', businessRoutes);
app.route('/api/customers', customerRoutes);
app.route('/api/ledger', ledgerRoutes);
app.route('/api/payments', paymentRoutes);
app.route('/api/invoices', invoiceRoutes);
app.route('/api/inventory', inventoryRoutes);
app.route('/api/sync', syncRoutes);
app.route('/api/attachments', attachmentRoutes);

// Global Error Handler
app.onError((err, c) => {
  console.error('[API Worker Error]:', err);
  return c.json(
    {
      error: 'Internal Server Error',
      message: err.message,
    },
    500
  );
});

export default app;
