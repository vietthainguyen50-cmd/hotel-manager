const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const { authenticateToken, authorizeRoles } = require('../middlewares/authMiddleware');
const {
  isCloudinaryConfigured,
  uploadBufferToCloudinary,
} = require('../utils/cloudinaryUpload');

const router = express.Router();

const BASE_UPLOADS_DIR = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : path.resolve(__dirname, '../../uploads');
const ROOM_TYPE_UPLOAD_DIR = path.join(BASE_UPLOADS_DIR, 'room-types');
const AVATAR_UPLOAD_DIR = path.join(BASE_UPLOADS_DIR, 'avatars');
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

function imageFileFilter(req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (Object.hasOwn(ALLOWED_MIME_EXT, file.mimetype) && ALLOWED_EXTENSIONS.has(ext)) {
    cb(null, true);
  } else {
    cb(new Error('Chỉ chấp nhận tệp ảnh định dạng JPG, PNG, WebP hoặc GIF.'));
  }
}

function createImageUploader(uploadDir, buildFilename, maxFiles = 1) {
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
    limits: { fileSize: 5 * 1024 * 1024, files: maxFiles },
    fileFilter: imageFileFilter,
  });
}

function createMemoryImageUploader(maxFiles = 1) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: maxFiles },
    fileFilter: imageFileFilter,
  });
}

function handleMultipleImagesUpload(diskUploader, memoryUploader, fieldName = 'images', maxCount = 6) {
  return (req, res, next) => {
    const activeUploader = isCloudinaryConfigured() ? memoryUploader : diskUploader;
    const middleware = activeUploader.array(fieldName, maxCount);
    middleware(req, res, (err) => {
      if (!err) return next();
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({
            message: 'Dung lượng ảnh vượt quá giới hạn tối đa 5MB.',
          });
        }
        if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
          return res.status(400).json({
            message: `Chỉ được tải lên tối đa ${maxCount} ảnh mỗi lần.`,
          });
        }
      }
      return res.status(400).json({
        message: err.message || 'Không thể tải tệp ảnh lên.',
      });
    });
  };
}

function handleSingleImageUpload(diskUploader, memoryUploader) {
  return (req, res, next) => {
    const activeUploader = isCloudinaryConfigured() ? memoryUploader : diskUploader;
    const middleware = activeUploader.single('image');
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
const roomTypeMemoryUpload = createMemoryImageUploader(1);

const roomTypeGalleryUpload = createImageUploader(
  ROOM_TYPE_UPLOAD_DIR,
  (req, ext) => `room-type-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`,
  6
);
const roomTypeGalleryMemoryUpload = createMemoryImageUploader(6);

const avatarUpload = createImageUploader(
  AVATAR_UPLOAD_DIR,
  (req, ext) => `avatar-${req.user.id}-${Date.now()}${ext}`
);
const avatarMemoryUpload = createMemoryImageUploader(1);

/**
 * POST /api/upload/room-type-image (chi admin)
 */
router.post(
  '/room-type-image',
  authenticateToken,
  authorizeRoles('admin'),
  handleSingleImageUpload(roomTypeUpload, roomTypeMemoryUpload),
  async (req, res, next) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: 'Vui lòng chọn tệp ảnh để tải lên.' });
      }
      if (isCloudinaryConfigured()) {
        const imageUrl = await uploadBufferToCloudinary(req.file.buffer, 'room-types');
        return res.status(201).json({ image_url: imageUrl });
      }
      return res.status(201).json({
        image_url: `/uploads/room-types/${req.file.filename}`,
      });
    } catch (error) {
      return next(error);
    }
  }
);

/**
 * POST /api/upload/room-type-gallery (chi admin, toi da 6 anh)
 */
router.post(
  '/room-type-gallery',
  authenticateToken,
  authorizeRoles('admin'),
  handleMultipleImagesUpload(roomTypeGalleryUpload, roomTypeGalleryMemoryUpload, 'images', 6),
  async (req, res, next) => {
    try {
      if (!req.files || req.files.length === 0) {
        return res.status(400).json({ message: 'Vui lòng chọn ít nhất một tệp ảnh để tải lên.' });
      }
      if (isCloudinaryConfigured()) {
        const imageUrls = await Promise.all(
          req.files.map((file) => uploadBufferToCloudinary(file.buffer, 'room-types'))
        );
        return res.status(201).json({ image_urls: imageUrls });
      }
      return res.status(201).json({
        image_urls: req.files.map((file) => `/uploads/room-types/${file.filename}`),
      });
    } catch (error) {
      return next(error);
    }
  }
);

/**
 * POST /api/upload/avatar (moi nguoi dung da dang nhap)
 */
router.post(
  '/avatar',
  authenticateToken,
  handleSingleImageUpload(avatarUpload, avatarMemoryUpload),
  async (req, res, next) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: 'Vui lòng chọn tệp ảnh để tải lên.' });
      }
      if (isCloudinaryConfigured()) {
        const imageUrl = await uploadBufferToCloudinary(req.file.buffer, 'avatars');
        return res.status(201).json({ image_url: imageUrl });
      }
      return res.status(201).json({
        image_url: `/uploads/avatars/${req.file.filename}`,
      });
    } catch (error) {
      return next(error);
    }
  }
);

module.exports = router;
