/**
 * ============================================================================
 * FIREBASE IN-CODE CONFIGURATION
 * ============================================================================
 */

export interface FirebaseProjectConfig {
  apiKey: string;
  authDomain: string;
  databaseURL?: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  measurementId?: string;
}

export const IN_CODE_FIREBASE_CONFIG: FirebaseProjectConfig = {
  apiKey: "AIzaSyAun6aJs4c11iJmX_9bWfOAcoJwLxirsB4",
  authDomain: "officeboy-tracker.firebaseapp.com",
  databaseURL: "https://officeboy-tracker-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "officeboy-tracker",
  storageBucket: "officeboy-tracker.firebasestorage.app",
  messagingSenderId: "230467607398",
  appId: "1:230467607398:web:6207c6225d53646e8b46a7",
  measurementId: "G-EX1HSV1K7L",
};

/**
 * Checks whether the in-code Firebase configuration has valid credentials
 */
export function isInCodeFirebaseConfigured(): boolean {
  return (
    Boolean(IN_CODE_FIREBASE_CONFIG.apiKey) &&
    IN_CODE_FIREBASE_CONFIG.apiKey !== "YOUR_API_KEY" &&
    Boolean(IN_CODE_FIREBASE_CONFIG.projectId) &&
    IN_CODE_FIREBASE_CONFIG.projectId !== "YOUR_PROJECT_ID"
  );
}
