import { io, Socket } from "socket.io-client";
import { getServerBaseUrl, getAuthToken } from "./apiClient";
import AsyncStorage from "@react-native-async-storage/async-storage";

let socket: Socket | null = null;
let connectedToken: string | null = null;
let connectPromise: Promise<Socket | null> | null = null;
let socketGeneration = 0;

type SocketChangeListener = (nextSocket: Socket | null) => void;
const socketChangeListeners = new Set<SocketChangeListener>();

const notifySocketChange = (nextSocket: Socket | null) => {
  socketChangeListeners.forEach((listener) => {
    try {
      listener(nextSocket);
    } catch {
      // ignore listener errors
    }
  });
};

export const subscribeSocketChange = (listener: SocketChangeListener): (() => void) => {
  socketChangeListeners.add(listener);
  return () => {
    socketChangeListeners.delete(listener);
  };
};

const FATAL_SOCKET_AUTH_REGEX =
  /authentication failed|invalid or expired token|missing token|access denied|subscription inactive/i;

/**
 * Initialize and connect Socket.IO client for real-time messaging
 */
export const connectSocket = async (explicitToken?: string): Promise<Socket | null> => {
  // If a connection attempt is already in-flight for the same token (or no override), share it
  if (connectPromise) {
    if (!explicitToken || !connectedToken || explicitToken === connectedToken) {
      return connectPromise;
    }
    // Caller supplied a different explicit token; wait briefly or tear down stale socket below
    try {
      await connectPromise;
    } catch {
      // ignore
    }
  }

  const myGeneration = socketGeneration;

  const currentPromise: Promise<Socket | null> = (async () => {
    let token = explicitToken || getAuthToken();

    if (!token) {
      try {
        const storedToken = await AsyncStorage.getItem("@student_token");
        if (storedToken) {
          token = storedToken;
        } else {
          const saved = await AsyncStorage.getItem("@student_user");
          if (saved) {
            const parsed = JSON.parse(saved);
            token = parsed?.token || parsed?.access_token || parsed?.data?.token || null;
          }
        }
      } catch {
        // ignore
      }
    }

    // Abort if disconnectSocket() ran while awaiting AsyncStorage
    if (myGeneration !== socketGeneration || !token) return null;

    const serverUrl = getServerBaseUrl();
    if (!serverUrl) {
      console.warn("[Student Socket Warning]: Missing server URL; skipping socket connection.");
      return null;
    }

    if (socket) {
      const currentUri = (socket as any).io?.uri || (socket as any).uri;
      const serverChanged = Boolean(currentUri && currentUri !== serverUrl);
      const tokenChanged = Boolean(connectedToken && connectedToken !== token);

      if (serverChanged || tokenChanged) {
        socket.disconnect();
        socket = null;
        connectedToken = null;
      } else if (socket.connected) {
        connectedToken = token;
        return socket;
      } else {
        socket.auth = { token };
        connectedToken = token;
        if (!(socket as any).active) {
          socket.connect();
        }
        return socket;
      }
    }

    connectedToken = token;
    const nextSocket = io(serverUrl, {
      auth: { token },
      transports: ["polling", "websocket"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });

    nextSocket.on("connect", () => {
      // Socket connected
    });

    nextSocket.on("connect_error", (error) => {
      const msg = String(error?.message || "");
      console.warn("[Student Socket Warning]:", msg);
      if (FATAL_SOCKET_AUTH_REGEX.test(msg)) {
        // Stop endless battery-draining reconnect loop on expired/revoked credentials
        nextSocket.disconnect();
      }
    });

    socket = nextSocket;
    notifySocketChange(nextSocket);
    return nextSocket;
  })();

  connectPromise = currentPromise;

  try {
    return await currentPromise;
  } finally {
    if (connectPromise === currentPromise) {
      connectPromise = null;
    }
  }
};

/**
 * Get active socket instance
 */
export const getSocket = (): Socket | null => {
  return socket;
};

/**
 * Disconnect socket on logout or background
 */
export const disconnectSocket = (): void => {
  socketGeneration += 1;
  if (socket) {
    socket.disconnect();
    socket = null;
  }
  connectedToken = null;
  connectPromise = null;
  notifySocketChange(null);
};

/**
 * Send real-time message via socket with response callback
 */
export const emitSendMessage = (
  payload: {
    receiverId: number | string;
    receiverRole: string;
    message?: string;
    file?: string | null;
    fileType?: string | null;
  },
  callback?: (res: any) => void
) => {
  if (socket && socket.connected) {
    let responded = false;
    const normalizedPayload = {
      ...payload,
      receiverId: Number(payload.receiverId),
      receiverRole: String(payload.receiverRole).toLowerCase(),
    };
    const timer = setTimeout(() => {
      if (!responded) {
        responded = true;
        if (typeof callback === "function") {
          callback({ success: false, timedOut: true, error: "Socket response timed out" });
        }
      }
    }, 6000);

    try {
      socket.emit("send_message", normalizedPayload, (response: any) => {
        if (!responded) {
          responded = true;
          clearTimeout(timer);
          if (typeof callback === "function") {
            callback(response);
          }
        }
      });
    } catch (err: any) {
      if (!responded) {
        responded = true;
        clearTimeout(timer);
        if (typeof callback === "function") {
          callback({ success: false, error: err?.message });
        }
      }
    }
  } else if (typeof callback === "function") {
    callback({ success: false, disconnected: true, error: "Socket not connected" });
  }
};

/**
 * Emit typing indicator
 */
export const emitTyping = (receiverId: number | string, receiverRole: string) => {
  if (socket && socket.connected) {
    socket.emit("typing", {
      receiverId: Number(receiverId),
      receiverRole: String(receiverRole).toLowerCase(),
    });
  }
};

/**
 * Emit stop typing indicator
 */
export const emitStopTyping = (receiverId: number | string, receiverRole: string) => {
  if (socket && socket.connected) {
    socket.emit("stop_typing", {
      receiverId: Number(receiverId),
      receiverRole: String(receiverRole).toLowerCase(),
    });
  }
};

/**
 * Mark conversation messages as read
 */
export const emitMarkRead = (
  senderId: number | string,
  senderRole: string,
  callback?: (res: any) => void
) => {
  if (socket && socket.connected) {
    try {
      socket.emit(
        "mark_read",
        { senderId: Number(senderId), senderRole: String(senderRole).toLowerCase() },
        (res: any) => {
          if (typeof callback === "function") callback(res);
        }
      );
    } catch {
      if (typeof callback === "function") callback({ success: false });
    }
  } else if (typeof callback === "function") {
    callback({ success: false });
  }
};

export default {
  connectSocket,
  getSocket,
  disconnectSocket,
  subscribeSocketChange,
  emitSendMessage,
  emitTyping,
  emitStopTyping,
  emitMarkRead,
};
