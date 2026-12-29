const { v2: cloudinary } = require('cloudinary');

function getCloudinaryCredentials() {
  const rawUrl = String(process.env.CLOUDINARY_URL || '').trim();
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === 'cloudinary:' && parsed.hostname && parsed.username && parsed.password) {
        return {
          cloud_name: decodeURIComponent(parsed.hostname),
          api_key: decodeURIComponent(parsed.username),
          api_secret: decodeURIComponent(parsed.password),
        };
      }
    } catch {
      return null;
    }
  }

  const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = String(process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = String(process.env.CLOUDINARY_API_SECRET || '').trim();

  if (cloudName && apiKey && apiSecret) {
    return {
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
    };
  }

  return null;
}

function isCloudinaryConfigured() {
  return getCloudinaryCredentials() !== null;
}

function uploadBufferToCloudinary(buffer, folder) {
  const creds = getCloudinaryCredentials();
  if (!creds) {
    throw new Error('Cloudinary chưa được cấu hình đầy đủ.');
  }

  cloudinary.config({
    ...creds,
    secure: true,
  });

  const safeFolder = String(folder || 'uploads').replace(/^\/+|\/+$/g, '');

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: `hotel-manager/${safeFolder}`,
        resource_type: 'image',
      },
      (error, result) => {
        if (error) {
          return reject(error);
        }
        if (!result || !result.secure_url) {
          return reject(new Error('Cloudinary không trả về URL ảnh hợp lệ.'));
        }
        return resolve(result.secure_url);
      }
    );

    stream.end(buffer);
  });
}

module.exports = {
  isCloudinaryConfigured,
  uploadBufferToCloudinary,
};
