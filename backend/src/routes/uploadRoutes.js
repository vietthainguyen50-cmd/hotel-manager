const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const { authenticateToken, authorizeRoles } = require('../middlewares/authMiddleware');

const router = express.Router();

const UPLOAD_DIR = path.resolve(__dirname, '../../uploads/room-types');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED_MIME_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    cb(null, UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    const ext = ALLOWED_MIME_EXT[file.mimetype] || '.jpg';
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
    cb(null, `room-type-${uniqueSuffix}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (Object.hasOwn(ALLOWED_MIME_EXT, file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Chỉ chấp nhận tệp ảnh định dạng JPG, PNG, WebP hoặc GIF.'));
    }
  },
});

/**
 * POST /api/upload/room-type-image (chi admin)
 */
router.post(
  '/room-type-image',
  authenticateToken,
  authorizeRoles('admin'),
  (req, res, next) => {
    upload.single('image')(req, res, (err) => {
      if (!err) return next();
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          message: 'Dung lượng ảnh vượt quá giới hạn tối đa 5MB.',
        });
      }
      return res.status(400).json({
        message: err.message || 'Không thể tải tệp ảnh lên.',
      });
    });
  },
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({ message: 'Vui lòng chọn tệp ảnh để tải lên.' });
    }
    return res.status(201).json({
      image_url: `/uploads/room-types/${req.file.filename}`,
    });
  }
);

module.exports = router;
