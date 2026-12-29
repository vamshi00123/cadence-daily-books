const admin = require("firebase-admin");

let cachedApp = null;

function getFirebaseAdmin() {
  if (cachedApp) return cachedApp;
  if (admin.apps && admin.apps.length > 0) {
    cachedApp = admin.apps[0];
    return cachedApp;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const rawKey = process.env.FIREBASE_PRIVATE_KEY || "";
  const privateKey = rawKey.replace(/\\n/g, "\n");

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Missing Firebase Admin credentials (FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY)."
    );
  }

  cachedApp = admin.initializeApp({
    credential: admin.credential.cert({
      projectId,
      clientEmail,
      privateKey,
    }),
  });
  return cachedApp;
}

function getDb() {
  return getFirebaseAdmin().firestore();
}

function getAuth() {
  return getFirebaseAdmin().auth();
}

function tryGetDb() {
  try {
    return getDb();
  } catch {
    return null;
  }
}

module.exports = {
  admin,
  getDb,
  tryGetDb,
  getAuth,
};
