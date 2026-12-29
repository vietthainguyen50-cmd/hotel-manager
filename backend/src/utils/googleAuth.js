const { OAuth2Client } = require('google-auth-library');

function getGoogleClientId() {
  return String(process.env.GOOGLE_CLIENT_ID || '').trim();
}

function isGoogleAuthConfigured() {
  return Boolean(getGoogleClientId());
}

async function verifyGoogleIdToken(idToken) {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error('Google Sign-In is not configured.');
  }

  const token = String(idToken || '').trim();
  if (!token) {
    throw new Error('Missing Google ID token.');
  }

  const client = new OAuth2Client(clientId);
  const ticket = await client.verifyIdToken({
    idToken: token,
    audience: clientId,
  });
  const payload = ticket.getPayload();

  if (!payload?.sub || !payload?.email || payload.email_verified !== true) {
    throw new Error('Invalid or unverified Google account payload.');
  }

  return {
    googleId: String(payload.sub),
    email: String(payload.email).trim().toLowerCase(),
    fullName: String(payload.name || '').trim(),
    avatarUrl:
      typeof payload.picture === 'string' && /^https:\/\//i.test(payload.picture)
        ? payload.picture
        : null,
  };
}

module.exports = {
  getGoogleClientId,
  isGoogleAuthConfigured,
  verifyGoogleIdToken,
};
