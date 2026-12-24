const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const { authenticateToken, authorizeRoles } = require('../middlewares/authMiddleware');

const router = express.Router();

const ROOM_TYPE_UPLOAD_DIR = path.resolve(__dirname, '../../uploads/room-types');
const AVATAR_UPLOAD_DIR = path.resolve(__dirname, '../../uploads/avatars');
fs.mkdirSync(ROOM_TYPE_UPLOAD_DIR, { recursive: true });
fs.mkdirSync(AVATAR_UPLOAD_DIR, { recursive: true });

const ALLOWED_MIME_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);

function createImageUploader(uploadDir, buildFilename) {
  const storage = multer.diskStorage({
    destination: (req, file, cb) => {
      fs.mkdirSync(uploadDir, { recursive: true });
      cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
      const ext = ALLOWED_MIME_EXT[file.mimetype] || '.jpg';
      cb(null, buildFilename(req, ext));
    },
  });

  return multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (Object.hasOwn(ALLOWED_MIME_EXT, file.mimetype) && ALLOWED_EXTENSIONS.has(ext)) {
        cb(null, true);
      } else {
        cb(new Error('Chỉ chấp nhận tệp ảnh định dạng JPG, PNG, WebP hoặc GIF.'));
      }
    },
  });
}

function handleSingleImageUpload(uploader) {
  const middleware = uploader.single('image');
  return (req, res, next) => {
    middleware(req, res, (err) => {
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
  };
}

const roomTypeUpload = createImageUploader(
  ROOM_TYPE_UPLOAD_DIR,
  (req, ext) => `room-type-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`
);

const avatarUpload = createImageUploader(
  AVATAR_UPLOAD_DIR,
  (req, ext) => `avatar-${req.user.id}-${Date.now()}${ext}`
);

/**
 * POST /api/upload/room-type-image (chi admin)
 */
router.post(
  '/room-type-image',
  authenticateToken,
  authorizeRoles('admin'),
  handleSingleImageUpload(roomTypeUpload),
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({ message: 'Vui lòng chọn tệp ảnh để tải lên.' });
    }
    return res.status(201).json({
      image_url: `/uploads/room-types/${req.file.filename}`,
    });
  }
);

/**
 * POST /api/upload/avatar (moi nguoi dung da dang nhap)
 */
router.post(
  '/avatar',
  authenticateToken,
  handleSingleImageUpload(avatarUpload),
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({ message: 'Vui lòng chọn tệp ảnh để tải lên.' });
    }
    return res.status(201).json({
      image_url: `/uploads/avatars/${req.file.filename}`,
    });
  }
);

module.exports = router;
