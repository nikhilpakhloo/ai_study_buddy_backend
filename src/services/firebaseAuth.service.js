import admin from "../config/firebase.js";

export const verifyGoogleToken = async (idToken) => {
  const decodedToken = await admin.auth().verifyIdToken(idToken, true);

  if (decodedToken.firebase?.sign_in_provider !== "google.com") {
    const error = new Error("Only Google sign-in is allowed");
    error.statusCode = 403;
    throw error;
  }

  if (!decodedToken.email || decodedToken.email_verified !== true) {
    const error = new Error("A verified Google email is required");
    error.statusCode = 403;
    throw error;
  }

  return decodedToken;
};
