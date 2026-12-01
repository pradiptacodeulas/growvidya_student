/**
 * Safe lazy loader for @react-native-firebase/messaging.
 * Returns null gracefully in runtimes where native Firebase is not linked (e.g., Expo Go / Web).
 */
export interface FirebaseMessagingBridge {
  module: any;
  instance: any;
}

export function getFirebaseMessagingBridge(): FirebaseMessagingBridge | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fbMessaging = require("@react-native-firebase/messaging");
    if (fbMessaging && typeof fbMessaging.getMessaging === "function") {
      return {
        module: fbMessaging,
        instance: fbMessaging.getMessaging(),
      };
    }
  } catch {
    // Native Firebase Messaging unavailable in this runtime
  }
  return null;
}
