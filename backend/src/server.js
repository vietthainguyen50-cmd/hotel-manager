require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { getDb, isTursoEnabled } = require('./config/db');
const { isCloudinaryConfigured } = require('./utils/cloudinaryUpload');

const authRoutes = require('./routes/authRoutes');
const roomRoutes = require('./routes/roomRoutes');
const roomTypeRoutes = require('./routes/roomTypeRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const adminRoutes = require('./routes/adminRoutes');
const uploadRoutes = require('./routes/uploadRoutes');
const chatRoutes = require('./routes/chatRoutes');
const reviewRoutes = require('./routes/reviewRoutes');
const pricingRoutes = require('./routes/pricingRoutes');
const webhookRoutes = require('./routes/webhookRoutes');
const { authenticateToken, authorizeRoles } = require('./middlewares/authMiddleware');
const { deleteReview } = require('./controllers/reviewController');

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
if (allowedOrigins.length === 0) {
  allowedOrigins.push('http://localhost:5173');
}
if (process.env.NODE_ENV !== 'production' && !allowedOrigins.includes('http://127.0.0.1:5173')) {
  allowedOrigins.push('http://127.0.0.1:5173');
}

app.set('trust proxy', 1);
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  })
);
app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));
const UPLOADS_DIR = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : path.join(__dirname, '../uploads');
app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; sandbox");
    },
  })
);

// Health check
app.get('/api/health', async (req, res, next) => {
  try {
    await getDb();
    if (process.env.NODE_ENV === 'production') {
      return res.json({
        status: 'ok',
        message: 'Hotel Manager API dang hoat dong',
      });
    }
    return res.json({
      status: 'ok',
      message: 'Hotel Manager API dang hoat dong',
      database: isTursoEnabled() ? 'turso' : 'sqlite',
      uploads: isCloudinaryConfigured() ? 'cloudinary' : 'local',
    });
  } catch (error) {
    return next(error);
  }
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api/room-types', roomTypeRoutes);
app.use('/api/bookings', bookingRoutes);
app.delete('/api/admin/reviews/:id', authenticateToken, authorizeRoles('admin'), deleteReview);
app.use('/api/admin', adminRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/webhooks', webhookRoutes);
app.use('/api', pricingRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ message: 'Không tìm thấy đường dẫn API yêu cầu.' });
});

// Centralized error handler
app.use((err, req, res, next) => {
  console.error('[API Error]', err);
  if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
    return res.status(400).json({
      message: 'Dữ liệu JSON gửi lên không hợp lệ.',
    });
  }
  const statusCode = Number(err.statusCode || err.status) || 500;
  if (process.env.NODE_ENV === 'production' && statusCode >= 500) {
    return res.status(500).json({
      message: 'Đã xảy ra lỗi máy chủ nội bộ. Vui lòng thử lại sau.',
    });
  }
  return res.status(statusCode).json({
    message: err.message || 'Đã xảy ra lỗi máy chủ nội bộ.',
  });
});

async function startServer() {
  await getDb();
  app.listen(PORT, () => {
    console.log(`Backend server dang chay tai http://localhost:${PORT}`);
  });
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Khong the khoi dong server:', err);
    process.exit(1);
  });
}

module.exports = app;
