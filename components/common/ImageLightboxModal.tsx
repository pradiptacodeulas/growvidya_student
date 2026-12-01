import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

export interface ImageLightboxModalProps {
  visible: boolean;
  url?: string | null;
  title?: string;
  onClose: () => void;
}

export function ImageLightboxModal({
  visible,
  url,
  title,
  onClose,
}: ImageLightboxModalProps) {
  const [loading, setLoading] = useState(Boolean(url));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (visible && url) {
      setLoading(true);
      setFailed(false);
    } else {
      setLoading(false);
      setFailed(false);
    }
  }, [visible, url]);

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <SafeAreaView style={styles.safe} edges={["top", "left", "right", "bottom"]}>
          <Pressable style={styles.header} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.title} numberOfLines={1}>
              {title || ""}
            </Text>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel="Close image preview"
            >
              <Ionicons name="close-circle" size={30} color="#FFFFFF" />
            </TouchableOpacity>
          </Pressable>
          <View style={styles.body}>
            {url ? (
              failed ? (
                <View style={styles.errorState}>
                  <Ionicons name="image-outline" size={44} color="rgba(255,255,255,0.65)" />
                  <Text style={styles.errorText}>Unable to load image.</Text>
                </View>
              ) : (
                <>
                  <Image
                    source={{ uri: url }}
                    style={styles.img}
                    resizeMode="contain"
                    onLoadStart={() => setLoading(true)}
                    onLoadEnd={() => setLoading(false)}
                    onError={() => {
                      setLoading(false);
                      setFailed(true);
                    }}
                  />
                  {loading && (
                    <View style={styles.loaderOverlay} pointerEvents="none">
                      <ActivityIndicator size="large" color="#FFFFFF" />
                    </View>
                  )}
                </>
              )
            ) : null}
          </View>
        </SafeAreaView>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(10, 14, 23, 0.94)",
  },
  safe: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  title: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
    flex: 1,
    marginRight: 12,
  },
  body: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 12,
  },
  img: {
    width: "100%",
    height: "100%",
  },
  loaderOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
  },
  errorState: {
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 24,
  },
  errorText: {
    color: "rgba(255, 255, 255, 0.8)",
    fontSize: 14,
    fontWeight: "600",
    textAlign: "center",
  },
});

export default ImageLightboxModal;
