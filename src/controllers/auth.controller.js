import { User } from "../models/User.model.js";
import { verifyGoogleToken } from "../services/firebaseAuth.service.js";

export const googleLogin = async (req, res, next) => {
  try {
    const { idToken } = req.body;

    if (typeof idToken !== "string" || !idToken.trim()) {
      return res.status(400).json({ message: "ID token is required" });
    }

    const decodedToken = await verifyGoogleToken(idToken);

    const user = await User.findOneAndUpdate(
      { firebaseUid: decodedToken.uid },
      {
        $set: {
          name: decodedToken.name || decodedToken.email.split("@")[0],
          email: decodedToken.email,
          photoURL: decodedToken.picture || null,
          provider: "google.com",
          lastLoginAt: new Date(),
        },
        $setOnInsert: {
          firebaseUid: decodedToken.uid,
        },
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );

    return res.status(200).json({
      message: "Login successful",
      user,
    });
  } catch (error) {
    return next(error);
  }
};

export const getCurrentUser = async (req, res, next) => {
  try {
    const user = await User.findOne({ firebaseUid: req.auth.uid });

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    return res.status(200).json({ user });
  } catch (error) {
    return next(error);
  }
};
