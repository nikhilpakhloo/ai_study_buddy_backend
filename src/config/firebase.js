import admin from "firebase-admin";
import { config } from "./rag.js";

const getCredential = () => {
  return admin.credential.cert({
    projectId: config.firebase.projectId,
    clientEmail: config.firebase.clientEmail,
    privateKey: config.firebase.privateKey,
  });
};

if (admin.apps.length === 0) {
  admin.initializeApp({
    credential: getCredential(),
  });
}

export default admin;
