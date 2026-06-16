import { verifyGoogleToken } from "../services/firebaseAuth.service.js";

export const requireGoogleAuth = async (req, res, next) => {
  try {
    const authorization = req.get("authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return res.status(401).json({ message: "Bearer token is required" });
    }

    const idToken = authorization.slice(7).trim();

    if (!idToken) {
      return res.status(401).json({ message: "Bearer token is required" });
    }

    req.auth = await verifyGoogleToken(idToken);
    return next();
  } catch (error) {
    return next(error);
  }
};
