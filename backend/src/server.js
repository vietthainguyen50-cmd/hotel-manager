require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const { getDb } = require('./config/db');

const authRoutes = require('./routes/authRoutes');
const roomRoutes = require('./routes/roomRoutes');
const roomTypeRoutes = require('./routes/roomTypeRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const adminRoutes = require('./routes/adminRoutes');
const uploadRoutes = require('./routes/uploadRoutes');
const chatRoutes = require('./routes/chatRoutes');

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

app.use(
  cors({
    origin: [CLIENT_URL, 'http://127.0.0.1:5173'],
    credentials: true,
  })
);
app.use(express.json());
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Health check
app.get('/api/health', async (req, res, next) => {
  try {
    await getDb();
    res.json({ status: 'ok', message: 'Hotel Manager API dang hoat dong' });
  } catch (error) {
    next(error);
  }
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api/room-types', roomTypeRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/chat', chatRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ message: 'Không tìm thấy đường dẫn API yêu cầu.' });
});

// Centralized error handler
app.use((err, req, res, next) => {
  console.error('[API Error]', err);
  res.status(err.statusCode || 500).json({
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
