const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const { authenticateToken, authorizeRoles } = require('../middlewares/authMiddleware');
const {
  avatarUploadRateLimiter,
  adminUploadRateLimiter,
} = require('../middlewares/rateLimitMiddleware');
const {
  isCloudinaryConfigured,
  uploadBufferToCloudinary,
} = require('../utils/cloudinaryUpload');

const router = express.Router();

function getBaseUploadsDir() {
  return process.env.UPLOADS_DIR
    ? path.resolve(process.env.UPLOADS_DIR)
    : path.resolve(__dirname, '../../uploads');
}

function getRoomTypeUploadDir() {
  return path.join(getBaseUploadsDir(), 'room-types');
}

function getAvatarUploadDir() {
  return path.join(getBaseUploadsDir(), 'avatars');
}

fs.mkdirSync(getRoomTypeUploadDir(), { recursive: true });
fs.mkdirSync(getAvatarUploadDir(), { recursive: true });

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

/**
 * Kiem tra magic bytes thuc te cua file anh de ngan gia mao duoi file / mimetype.
 */
function detectImageExtension(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return '.jpg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return '.png';
  }

  // GIF: GIF87a or GIF89a
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38 &&
    (buffer[4] === 0x37 || buffer[4] === 0x39) &&
    buffer[5] === 0x61
  ) {
    return '.gif';
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return '.webp';
  }

  return null;
}

function createMemoryImageUploader(maxFiles = 1) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: maxFiles },
    fileFilter: imageFileFilter,
  });
}

function handleMultipleImagesUpload(memoryUploader, fieldName = 'images', maxCount = 6) {
  return (req, res, next) => {
    const middleware = memoryUploader.array(fieldName, maxCount);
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

function handleSingleImageUpload(memoryUploader) {
  return (req, res, next) => {
    const middleware = memoryUploader.single('image');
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

async function persistValidatedImage(file, folder, filename) {
  if (isCloudinaryConfigured()) {
    return uploadBufferToCloudinary(file.buffer, folder);
  }
  const targetDir = folder === 'avatars' ? getAvatarUploadDir() : getRoomTypeUploadDir();
  fs.mkdirSync(targetDir, { recursive: true });
  await fs.promises.writeFile(path.join(targetDir, filename), file.buffer);
  return `/uploads/${folder}/${filename}`;
}

const roomTypeMemoryUpload = createMemoryImageUploader(1);
const roomTypeGalleryMemoryUpload = createMemoryImageUploader(6);
const avatarMemoryUpload = createMemoryImageUploader(1);

/**
 * POST /api/upload/room-type-image (chi admin)
 */
router.post(
  '/room-type-image',
  authenticateToken,
  authorizeRoles('admin'),
  adminUploadRateLimiter,
  handleSingleImageUpload(roomTypeMemoryUpload),
  async (req, res, next) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: 'Vui lòng chọn tệp ảnh để tải lên.' });
      }
      const ext = detectImageExtension(req.file.buffer);
      if (!ext) {
        return res.status(400).json({
          message: 'Nội dung tệp ảnh không hợp lệ hoặc bị giả mạo định dạng.',
        });
      }
      const filename = `room-type-${Date.now()}-${crypto.randomInt(100000, 999999)}${ext}`;
      const imageUrl = await persistValidatedImage(req.file, 'room-types', filename);
      return res.status(201).json({ image_url: imageUrl });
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
  adminUploadRateLimiter,
  handleMultipleImagesUpload(roomTypeGalleryMemoryUpload, 'images', 6),
  async (req, res, next) => {
    try {
      if (!req.files || req.files.length === 0) {
        return res.status(400).json({ message: 'Vui lòng chọn ít nhất một tệp ảnh để tải lên.' });
      }
      const validated = [];
      for (const file of req.files) {
        const ext = detectImageExtension(file.buffer);
        if (!ext) {
          return res.status(400).json({
            message: 'Nội dung tệp ảnh không hợp lệ hoặc bị giả mạo định dạng.',
          });
        }
        validated.push({ file, ext });
      }
      const imageUrls = await Promise.all(
        validated.map(({ file, ext }) => {
          const filename = `room-type-${Date.now()}-${crypto.randomInt(100000, 999999)}${ext}`;
          return persistValidatedImage(file, 'room-types', filename);
        })
      );
      return res.status(201).json({ image_urls: imageUrls });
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
  avatarUploadRateLimiter,
  handleSingleImageUpload(avatarMemoryUpload),
  async (req, res, next) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: 'Vui lòng chọn tệp ảnh để tải lên.' });
      }
      const ext = detectImageExtension(req.file.buffer);
      if (!ext) {
        return res.status(400).json({
          message: 'Nội dung tệp ảnh không hợp lệ hoặc bị giả mạo định dạng.',
        });
      }
      const filename = `avatar-${req.user.id}-${Date.now()}${ext}`;
      const imageUrl = await persistValidatedImage(req.file, 'avatars', filename);
      return res.status(201).json({ image_url: imageUrl });
    } catch (error) {
      return next(error);
    }
  }
);

module.exports = router;
