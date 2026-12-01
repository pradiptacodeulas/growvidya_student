import { Linking, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as IntentLauncher from "expo-intent-launcher";
import * as WebBrowser from "expo-web-browser";
import Toast from "react-native-toast-message";
import { getFileUrl } from "../services/apiClient";

const DOWNLOAD_DIR_URI_KEY = "@student_download_dir_uri";
const SAF_SUBFOLDER_KEY_PREFIX = "@student_download_subdir_";
const DOWNLOADED_REGISTRY_KEY = "@student_downloaded_files_v1";
// Cap base64-in-memory SAF transfers on Android to avoid OOM crashes on huge PDFs/media
const MAX_SAF_BASE64_BYTES = 15 * 1024 * 1024;

export type DownloadCategory = "images" | "documents";

export interface DownloadedFileRecord {
  uri: string;
  dirUri?: string;
  category: DownloadCategory;
  filename: string;
  savedAt: number;
}

export interface SaveRemoteFileResult {
  saved: boolean;
  alreadyExists?: boolean;
  usedFallback?: boolean;
  cancelled?: boolean;
  uri?: string;
  category?: DownloadCategory;
}

let registryCache: Record<string, DownloadedFileRecord> | null = null;

/**
 * Clear in-memory download registry cache (call on logout/account switch).
 */
export const clearDownloadRegistryCache = (): void => {
  registryCache = null;
};

const extractFileExtension = (filenameOrUrl?: string | null): string => {
  const clean = stripUrlQuery(filenameOrUrl || "").toLowerCase().trim();
  const match = clean.match(/\.([a-z0-9]{1,8})$/);
  return match ? match[1] : "";
};

const ensureFilenameExtension = (name: string, fallbackUrl?: string, explicitType?: string): string => {
  if (extractFileExtension(name)) return name;
  const urlExt = extractFileExtension(fallbackUrl);
  if (urlExt) return `${name}.${urlExt}`;
  const mime = (explicitType || "").toLowerCase();
  if (mime.includes("pdf")) return `${name}.pdf`;
  if (mime.includes("png")) return `${name}.png`;
  if (mime.includes("webp")) return `${name}.webp`;
  if (mime.includes("gif")) return `${name}.gif`;
  if (mime.includes("jpeg") || mime.includes("jpg")) return `${name}.jpg`;
  return name;
};

export const inferMimeType = (
  filenameOrUrl?: string | null,
  explicitType?: string,
  fallbackUrl?: string | null
): string => {
  if (explicitType && explicitType.includes("/")) {
    return explicitType;
  }
  const ext = extractFileExtension(filenameOrUrl) || extractFileExtension(fallbackUrl);

  switch (ext) {
    case "pdf":
      return "application/pdf";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "gif":
      return "image/gif";
    case "bmp":
      return "image/bmp";
    case "svg":
      return "image/svg+xml";
    case "doc":
      return "application/msword";
    case "docx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    case "xls":
      return "application/vnd.ms-excel";
    case "xlsx":
      return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    case "ppt":
      return "application/vnd.ms-powerpoint";
    case "pptx":
      return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
    case "csv":
      return "text/csv";
    case "txt":
      return "text/plain";
    default:
      return "*/*";
  }
};

export const inferDownloadCategory = (
  filenameOrUrl?: string | null,
  explicitType?: string,
  fallbackUrl?: string | null
): DownloadCategory => {
  const explicit = (explicitType || "").toLowerCase().trim();
  if (explicit.startsWith("image/")) {
    return "images";
  }
  const inferred = inferMimeType(filenameOrUrl, explicitType, fallbackUrl);
  if (inferred.startsWith("image/")) {
    return "images";
  }
  return "documents";
};

export const stripUrlQuery = (raw: string): string => raw.split("?")[0].split("#")[0];

export const extractSafeFilename = (urlOrPath?: string | null, fallback = "file"): string => {
  if (!urlOrPath) return fallback;
  const withoutQuery = stripUrlQuery(urlOrPath);
  const raw = withoutQuery.split("/").pop() || fallback;
  try {
    return decodeURIComponent(raw).replace(/[^a-zA-Z0-9._-]/g, "_") || fallback;
  } catch {
    return raw.replace(/[^a-zA-Z0-9._-]/g, "_") || fallback;
  }
};

export const extractDisplayFilename = (
  urlOrPath?: string | null,
  fallback = "Document"
): string => {
  if (!urlOrPath) return fallback;
  const withoutQuery = stripUrlQuery(urlOrPath);
  const raw = withoutQuery.split("/").pop() || fallback;
  try {
    return decodeURIComponent(raw) || fallback;
  } catch {
    return raw || fallback;
  }
};

export const formatFileSize = (size?: string | number | null): string => {
  if (size === undefined || size === null || size === "") return "";
  const num = Number(size);
  if (Number.isNaN(num)) return String(size).trim();
  if (num <= 0) return "";
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
};

/**
 * Deterministic short hash of the query-stripped URL so two distinct remote files
 * with the same basename (e.g. "Photo.jpg" or "document.pdf") never overwrite or
 * collide with each other in local cache/downloads storage.
 */
const hashUrlPath = (url: string): string => {
  const clean = stripUrlQuery(url);
  let hash = 5381;
  for (let i = 0; i < clean.length; i++) {
    hash = ((hash << 5) + hash + clean.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
};

export const buildUniqueFilename = (
  url: string,
  preferredName?: string,
  fallback = "file"
): string => {
  const safe = extractSafeFilename(preferredName || url, fallback);
  const prefix = hashUrlPath(url);
  return `${prefix}_${safe}`;
};

const normalizeDownloadKey = (rawPath?: string | null): string => {
  const full = getFileUrl(rawPath);
  return full ? stripUrlQuery(full) : "";
};

const getAppCategoryFolder = (category: DownloadCategory): string => {
  const baseDir = FileSystem.documentDirectory || FileSystem.cacheDirectory || "";
  return `${baseDir}${category}/`;
};

const getDeterministicAppFileUri = (
  url: string,
  category: DownloadCategory,
  preferredName?: string
): string => {
  const fallback = category === "images" ? "photo.jpg" : "document";
  const cleanName = buildUniqueFilename(url, preferredName, fallback);
  return `${getAppCategoryFolder(category)}${cleanName}`;
};

const loadDownloadRegistry = async (): Promise<Record<string, DownloadedFileRecord>> => {
  if (registryCache) return registryCache;
  try {
    const raw = await AsyncStorage.getItem(DOWNLOADED_REGISTRY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        registryCache = parsed;
        return registryCache!;
      }
    }
  } catch {
    // ignore corrupted cache
  }
  registryCache = {};
  return registryCache;
};

const saveDownloadRegistry = async (
  registry: Record<string, DownloadedFileRecord>
): Promise<void> => {
  registryCache = registry;
  try {
    await AsyncStorage.setItem(DOWNLOADED_REGISTRY_KEY, JSON.stringify(registry));
  } catch {
    // ignore storage quota errors
  }
};

const recordDownloadedFile = async (
  url: string,
  record: DownloadedFileRecord
): Promise<void> => {
  const key = normalizeDownloadKey(url);
  if (!key) return;
  const registry = await loadDownloadRegistry();
  const next = { ...registry, [key]: record };
  await saveDownloadRegistry(next);
};

const getSafEntryName = (safUri: string): string => {
  try {
    const decoded = decodeURIComponent(safUri).replace(/\/+$/, "");
    const tail = decoded.split("/").pop() || decoded;
    return tail.split(":").pop() || tail;
  } catch {
    return safUri;
  }
};

const safeDecodeUri = (uri: string): string => {
  try {
    return decodeURIComponent(uri);
  } catch {
    return uri;
  }
};

const ensureSafCategoryDir = async (
  baseDirUri: string,
  category: DownloadCategory
): Promise<string> => {
  const folderName = category === "images" ? "Images" : "Documents";
  const subDirCacheKey = `${SAF_SUBFOLDER_KEY_PREFIX}${category}`;

  // 1. Reuse cached subfolder URI only if still valid AND belongs to baseDirUri
  const cachedSubRaw = await AsyncStorage.getItem(subDirCacheKey).catch(() => null);
  if (cachedSubRaw) {
    let cachedSubUri: string | null = null;
    try {
      const parsed = JSON.parse(cachedSubRaw);
      if (parsed && parsed.baseDirUri === baseDirUri && typeof parsed.subDirUri === "string") {
        cachedSubUri = parsed.subDirUri;
      }
    } catch {
      // Legacy plain-string cache entry; invalidate so we verify against current baseDirUri
    }
    if (cachedSubUri) {
      try {
        await FileSystem.StorageAccessFramework.readDirectoryAsync(cachedSubUri);
        return cachedSubUri;
      } catch {
        await AsyncStorage.removeItem(subDirCacheKey).catch(() => {});
      }
    } else {
      await AsyncStorage.removeItem(subDirCacheKey).catch(() => {});
    }
  }

  // 2. Look for an existing "Images" or "Documents" folder inside baseDirUri
  const existingEntries = await FileSystem.StorageAccessFramework.readDirectoryAsync(baseDirUri);
  const existingMatch = existingEntries.find(
    (entryUri) => getSafEntryName(entryUri).toLowerCase() === folderName.toLowerCase()
  );
  if (existingMatch) {
    try {
      // Confirm the matched entry is a readable directory
      await FileSystem.StorageAccessFramework.readDirectoryAsync(existingMatch);
      await AsyncStorage.setItem(
        subDirCacheKey,
        JSON.stringify({ baseDirUri, subDirUri: existingMatch })
      ).catch(() => {});
      return existingMatch;
    } catch {
      // Not a directory or unreadable; fall through to create
    }
  }

  // 3. Create the category subfolder inside baseDirUri
  const createdUri = await FileSystem.StorageAccessFramework.makeDirectoryAsync(
    baseDirUri,
    folderName
  );
  await AsyncStorage.setItem(
    subDirCacheKey,
    JSON.stringify({ baseDirUri, subDirUri: createdUri })
  ).catch(() => {});
  return createdUri;
};

const clearStoredSafDirs = async (): Promise<void> => {
  await AsyncStorage.multiRemove([
    DOWNLOAD_DIR_URI_KEY,
    `${SAF_SUBFOLDER_KEY_PREFIX}images`,
    `${SAF_SUBFOLDER_KEY_PREFIX}documents`,
  ]).catch(() => {});
};

const verifyRecordOnDisk = async (
  record: DownloadedFileRecord,
  safDirListingCache: Map<string, Set<string> | null>
): Promise<boolean> => {
  if (!record?.uri) return false;

  if (record.uri.startsWith("content://")) {
    if (Platform.OS !== "android") return false;

    // Prefer batched SAF directory listing so we check existence accurately in 1 call per folder
    if (record.dirUri) {
      let dirEntries = safDirListingCache.get(record.dirUri);
      if (dirEntries === undefined) {
        try {
          const list = await FileSystem.StorageAccessFramework.readDirectoryAsync(record.dirUri);
          dirEntries = new Set(list.map(safeDecodeUri));
        } catch {
          dirEntries = null;
        }
        safDirListingCache.set(record.dirUri, dirEntries);
      }
      if (dirEntries !== null) {
        return dirEntries.has(safeDecodeUri(record.uri));
      }
    }

    // Fallback to getInfoAsync if dirUri wasn't readable
    try {
      const info = await FileSystem.getInfoAsync(record.uri);
      return Boolean(info.exists);
    } catch {
      return false;
    }
  }

  try {
    const info = await FileSystem.getInfoAsync(record.uri);
    return Boolean(info.exists);
  } catch {
    return false;
  }
};

/**
 * Verify whether a single remote file is currently downloaded on device storage
 * (checking both the persisted SAF/app registry and the deterministic app category folder).
 * Automatically prunes stale entries if the user deleted the file externally.
 */
export const getVerifiedDownloadedRecord = async (
  rawPath?: string | null,
  preferredName?: string,
  fileType?: string
): Promise<DownloadedFileRecord | null> => {
  const url = getFileUrl(rawPath);
  const key = normalizeDownloadKey(rawPath);
  if (!url || !key) return null;

  const registry = await loadDownloadRegistry();
  const safDirCache = new Map<string, Set<string> | null>();
  const existing = registry[key];

  if (existing) {
    const stillExists = await verifyRecordOnDisk(existing, safDirCache);
    if (stillExists) {
      return existing;
    }
    // Prune stale record (e.g. user deleted the file from Downloads)
    const next = { ...registry };
    delete next[key];
    await saveDownloadRegistry(next);
  }

  // Also check deterministic app-storage category folder (images/ or documents/)
  const category = inferDownloadCategory(preferredName, fileType, url);
  const candidateUri = getDeterministicAppFileUri(url, category, preferredName);
  try {
    const info = await FileSystem.getInfoAsync(candidateUri);
    if (info.exists) {
      const recovered: DownloadedFileRecord = {
        uri: candidateUri,
        category,
        filename: extractSafeFilename(preferredName || url, category === "images" ? "photo.jpg" : "document"),
        savedAt: Date.now(),
      };
      await recordDownloadedFile(url, recovered);
      return recovered;
    }
  } catch {
    // ignore stat errors
  }

  return null;
};

/**
 * Batch-verify a list of remote attachments against device storage.
 * Reads each Android SAF subfolder at most once per call for fast chat hydration.
 * Returns a map keyed by the exact input `url` -> verified local/SAF URI.
 */
export const getVerifiedDownloadedMap = async (
  items: { url: string; filename?: string; fileType?: string }[]
): Promise<Record<string, string>> => {
  if (!items.length) return {};

  const registry = await loadDownloadRegistry();
  const safDirCache = new Map<string, Set<string> | null>();
  const verifiedMap: Record<string, string> = {};
  let registryDirty = false;
  const updatedRegistry = { ...registry };

  const seenUrls = new Set<string>();

  for (const item of items) {
    const rawUrl = item.url;
    if (!rawUrl || seenUrls.has(rawUrl)) continue;
    seenUrls.add(rawUrl);

    const key = normalizeDownloadKey(rawUrl);
    if (!key) continue;

    const existing = updatedRegistry[key];
    if (existing) {
      const stillExists = await verifyRecordOnDisk(existing, safDirCache);
      if (stillExists) {
        verifiedMap[rawUrl] = existing.uri;
        continue;
      }
      delete updatedRegistry[key];
      registryDirty = true;
    }

    const fullUrl = getFileUrl(rawUrl);
    if (!fullUrl) continue;
    const category = inferDownloadCategory(item.filename, item.fileType, fullUrl);
    const candidateUri = getDeterministicAppFileUri(fullUrl, category, item.filename);
    try {
      const info = await FileSystem.getInfoAsync(candidateUri);
      if (info.exists) {
        verifiedMap[rawUrl] = candidateUri;
        updatedRegistry[key] = {
          uri: candidateUri,
          category,
          filename: extractSafeFilename(
            item.filename || fullUrl,
            category === "images" ? "photo.jpg" : "document"
          ),
          savedAt: Date.now(),
        };
        registryDirty = true;
      }
    } catch {
      // ignore stat errors
    }
  }

  if (registryDirty) {
    await saveDownloadRegistry(updatedRegistry);
  }

  return verifiedMap;
};

/**
 * Get file size in bytes using reported size or FileSystem.getInfoAsync fallback.
 */
export const getLocalFileSize = async (
  uri: string,
  reportedSize?: number | null
): Promise<number> => {
  if (typeof reportedSize === "number" && reportedSize > 0) {
    return reportedSize;
  }
  if (!uri) return 0;
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (info.exists && "size" in info && typeof info.size === "number") {
      return info.size;
    }
  } catch {
    // ignore if unable to stat
  }
  return 0;
};

/**
 * Open a remote school file/document in the device's default browser/viewer.
 */
export const openRemoteFile = async (
  rawPath?: string | null,
  unavailableMsg = "No file URL is attached."
): Promise<void> => {
  const url = getFileUrl(rawPath);
  if (!url) {
    Toast.show({
      type: "error",
      text1: "File Unavailable",
      text2: unavailableMsg,
    });
    return;
  }
  try {
    await Linking.openURL(url);
  } catch {
    Toast.show({
      type: "error",
      text1: "Unable to Open File",
      text2: "No compatible app was found to view this file.",
    });
  }
};

/**
 * Download a remote file to cache and open the native Share sheet (or browser fallback).
 */
export const downloadAndShareRemoteFile = async (
  rawPath?: string | null,
  preferredName?: string
): Promise<void> => {
  const url = getFileUrl(rawPath);
  if (!url) {
    Toast.show({
      type: "error",
      text1: "Download Unavailable",
      text2: "No file URL is attached.",
    });
    return;
  }

  const cleanName = buildUniqueFilename(url, preferredName, `file_${Date.now()}`);
  const baseDir = FileSystem.cacheDirectory || FileSystem.documentDirectory || "";
  const destinationUri = `${baseDir}${cleanName}`;

  const existing = await FileSystem.getInfoAsync(destinationUri);
  let shareUri = destinationUri;
  if (!existing.exists) {
    const result = await FileSystem.downloadAsync(url, destinationUri);
    if (result.status !== 200 && result.status !== 304) {
      throw new Error(`Download failed (${result.status})`);
    }
    shareUri = result.uri;
  }

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(shareUri);
  } else {
    await Linking.openURL(url);
  }
};

/**
 * Download a remote file directly into the app's persistent category directory:
 * - Images    -> `${documentDirectory}images/`
 * - Documents -> `${documentDirectory}documents/`
 */
export const downloadFileToAppStorage = async (
  url: string,
  preferredName?: string,
  fileType?: string
): Promise<{ uri: string; alreadyExists: boolean; category: DownloadCategory }> => {
  const category = inferDownloadCategory(preferredName || url, fileType);
  const folder = getAppCategoryFolder(category);

  const dirInfo = await FileSystem.getInfoAsync(folder);
  if (!dirInfo.exists) {
    await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
  }

  const destinationUri = getDeterministicAppFileUri(url, category, preferredName);
  const existingInfo = await FileSystem.getInfoAsync(destinationUri);
  if (existingInfo.exists) {
    return { uri: destinationUri, alreadyExists: true, category };
  }

  const downloadResult = await FileSystem.downloadAsync(url, destinationUri);
  if (downloadResult.status !== 200 && downloadResult.status !== 304) {
    throw new Error(`Download failed with status ${downloadResult.status}`);
  }
  return { uri: downloadResult.uri, alreadyExists: false, category };
};

/**
 * Download & save a remote file onto the user's device storage into categorized folders:
 * - Android: Saves into `<PickedFolder>/Images/` or `<PickedFolder>/Documents/` via SAF
 *   and remembers the folder. If the user cancels or SAF is unavailable, falls back seamlessly
 *   to `${documentDirectory}images/` or `${documentDirectory}documents/`.
 * - iOS: Saves into `${documentDirectory}images/` or `${documentDirectory}documents/`.
 * Checks on-disk registry first to prevent duplicate downloads.
 */
export const saveRemoteFileToDevice = async (
  rawPath?: string | null,
  preferredName?: string,
  fileType?: string
): Promise<SaveRemoteFileResult> => {
  const url = getFileUrl(rawPath);
  if (!url) {
    Toast.show({
      type: "error",
      text1: "Download Unavailable",
      text2: "No file URL is attached.",
    });
    return { saved: false };
  }

  const category = inferDownloadCategory(preferredName, fileType, url);
  const baseDisplayName = extractSafeFilename(
    preferredName || url,
    category === "images" ? `photo_${Date.now()}.jpg` : `document_${Date.now()}`
  );
  const displaySafeName = ensureFilenameExtension(baseDisplayName, url, fileType);
  const mimeType = inferMimeType(displaySafeName, fileType, url);

  // 1. Check if this file is already saved and verified on disk
  const existing = await getVerifiedDownloadedRecord(url, displaySafeName, fileType);
  if (existing) {
    return {
      saved: true,
      alreadyExists: true,
      uri: existing.uri,
      category: existing.category,
    };
  }

  // 2. Android: save into SAF Images/ or Documents/ subfolder, with automatic fallback to app storage
  if (Platform.OS === "android") {
    const cacheDir = FileSystem.cacheDirectory || FileSystem.documentDirectory || "";
    const tempUri = `${cacheDir}${buildUniqueFilename(url, displaySafeName, `file_${Date.now()}`)}`;
    let downloadedTemp = false;

    try {
      const existingTemp = await FileSystem.getInfoAsync(tempUri);
      let localSourceUri = tempUri;
      if (!existingTemp.exists) {
        const downloadResult = await FileSystem.downloadAsync(url, tempUri);
        if (downloadResult.status !== 200 && downloadResult.status !== 304) {
          throw new Error(`Download failed (${downloadResult.status})`);
        }
        localSourceUri = downloadResult.uri;
        downloadedTemp = true;
      }

      const saveFallbackToAppFolder = async (): Promise<SaveRemoteFileResult> => {
        const folder = getAppCategoryFolder(category);
        const dirInfo = await FileSystem.getInfoAsync(folder);
        if (!dirInfo.exists) {
          await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
        }
        const destUri = getDeterministicAppFileUri(url, category, displaySafeName);
        const destInfo = await FileSystem.getInfoAsync(destUri);
        if (!destInfo.exists) {
          await FileSystem.copyAsync({ from: localSourceUri, to: destUri });
        }
        await recordDownloadedFile(url, {
          uri: destUri,
          category,
          filename: displaySafeName,
          savedAt: Date.now(),
        });
        return {
          saved: true,
          alreadyExists: destInfo.exists,
          usedFallback: true,
          uri: destUri,
          category,
        };
      };

      // Guard against Base64 OOM crashes on very large files by saving directly to app storage
      const fileSize = await getLocalFileSize(localSourceUri);
      if (fileSize > MAX_SAF_BASE64_BYTES) {
        return await saveFallbackToAppFolder();
      }

      const writeToSafCategory = async (
        baseDirUri: string
      ): Promise<{ safUri: string; categoryDirUri: string }> => {
        const base64Data = await FileSystem.readAsStringAsync(localSourceUri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        const categoryDirUri = await ensureSafCategoryDir(baseDirUri, category);
        const safUri = await FileSystem.StorageAccessFramework.createFileAsync(
          categoryDirUri,
          displaySafeName,
          mimeType === "*/*" ? "application/octet-stream" : mimeType
        );
        await FileSystem.writeAsStringAsync(safUri, base64Data, {
          encoding: FileSystem.EncodingType.Base64,
        });
        return { safUri, categoryDirUri };
      };

      const savedDirUri = await AsyncStorage.getItem(DOWNLOAD_DIR_URI_KEY);
      if (savedDirUri) {
        try {
          const { safUri, categoryDirUri } = await writeToSafCategory(savedDirUri);
          await recordDownloadedFile(url, {
            uri: safUri,
            dirUri: categoryDirUri,
            category,
            filename: displaySafeName,
            savedAt: Date.now(),
          });
          return { saved: true, alreadyExists: false, usedFallback: false, uri: safUri, category };
        } catch {
          // Stored SAF permission may have been revoked; clear and prompt again below
          await clearStoredSafDirs();
        }
      }

      try {
        const permission =
          await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (permission.granted && permission.directoryUri) {
          await AsyncStorage.setItem(DOWNLOAD_DIR_URI_KEY, permission.directoryUri).catch(() => {});
          const { safUri, categoryDirUri } = await writeToSafCategory(permission.directoryUri);
          await recordDownloadedFile(url, {
            uri: safUri,
            dirUri: categoryDirUri,
            category,
            filename: displaySafeName,
            savedAt: Date.now(),
          });
          return { saved: true, alreadyExists: false, usedFallback: false, uri: safUri, category };
        }
        // User dismissed SAF picker: save to app storage fallback cleanly
      } catch {
        // SAF unavailable or write failed; fall back to app category folder
      }

      return await saveFallbackToAppFolder();
    } finally {
      if (downloadedTemp) {
        FileSystem.deleteAsync(tempUri, { idempotent: true }).catch(() => {});
      }
    }
  }

  // 3. iOS: save into persistent app/images or app/documents folder
  const { uri, alreadyExists } = await downloadFileToAppStorage(url, displaySafeName, fileType);
  await recordDownloadedFile(url, {
    uri,
    category,
    filename: displaySafeName,
    savedAt: Date.now(),
  });
  return { saved: true, alreadyExists, usedFallback: false, uri, category };
};

/**
 * Open a document/PDF using the OS preferred-app viewer.
 * Reuses a downloaded local app copy if present, otherwise caches temporarily.
 */
export const openDocumentInSystemViewer = async (
  url: string,
  filename?: string,
  fileType?: string
): Promise<string> => {
  const cleanUrl = stripUrlQuery(url);
  const rawSafeName = buildUniqueFilename(url, filename || cleanUrl, "document.pdf");
  let safeName = ensureFilenameExtension(rawSafeName, cleanUrl, fileType);

  const isPdf = Boolean(
    (fileType && fileType.toLowerCase().includes("pdf")) ||
      /\.pdf$/i.test(safeName) ||
      /\.pdf$/i.test(cleanUrl)
  );
  if (isPdf && !safeName.toLowerCase().endsWith(".pdf")) {
    safeName += ".pdf";
  }

  const mimeType = isPdf ? "application/pdf" : inferMimeType(safeName, fileType, cleanUrl);

  // Reuse an already-downloaded local file:// copy from app/documents if available
  const existingRecord = await getVerifiedDownloadedRecord(url, filename, fileType);
  let localUri: string | null =
    existingRecord && existingRecord.uri.startsWith("file://") ? existingRecord.uri : null;

  if (!localUri) {
    const localDir = FileSystem.cacheDirectory || FileSystem.documentDirectory || "";
    const destinationUri = `${localDir}${safeName}`;
    const fileInfo = await FileSystem.getInfoAsync(destinationUri);
    localUri = destinationUri;
    if (!fileInfo.exists) {
      const downloadRes = await FileSystem.downloadAsync(url, destinationUri);
      if (downloadRes.status !== 200 && downloadRes.status !== 304) {
        throw new Error(`Failed to download file (Status ${downloadRes.status})`);
      }
      localUri = downloadRes.uri;
    }
  }

  if (Platform.OS === "android") {
    try {
      const contentUri = await FileSystem.getContentUriAsync(localUri);
      await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
        data: contentUri,
        flags: 1,
        type: mimeType,
      });
      return localUri;
    } catch (intentErr) {
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(localUri, {
          mimeType,
          dialogTitle: "Open with",
        });
        return localUri;
      }
      throw intentErr;
    }
  }

  // On iOS, open the already-downloaded local file via QuickLook/Share sheet instead of
  // re-downloading in Safari with a ?token= query parameter exposed in the URL bar.
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(localUri, {
      mimeType,
      UTI: isPdf ? "com.adobe.pdf" : undefined,
      dialogTitle: "Open document",
    });
    return localUri;
  }

  await WebBrowser.openBrowserAsync(url);
  return localUri;
};

/**
 * Open an image in the device gallery/photos viewer.
 * Reuses a downloaded local app/images copy if present, otherwise caches temporarily.
 */
export const openImageInSystemGallery = async (url: string): Promise<string> => {
  const cleanUrl = stripUrlQuery(url);
  let safeName = buildUniqueFilename(url, cleanUrl, `photo_${Date.now()}.jpg`);
  if (!/\.(jpe?g|png|webp|gif)$/i.test(safeName)) {
    safeName += ".jpg";
  }

  const existingRecord = await getVerifiedDownloadedRecord(url, safeName, "image/jpeg");
  let localUri: string | null =
    existingRecord && existingRecord.uri.startsWith("file://") ? existingRecord.uri : null;

  if (!localUri) {
    const localDir = FileSystem.cacheDirectory || FileSystem.documentDirectory || "";
    const destinationUri = `${localDir}${safeName}`;
    const fileInfo = await FileSystem.getInfoAsync(destinationUri);
    localUri = destinationUri;
    if (!fileInfo.exists) {
      const downloadRes = await FileSystem.downloadAsync(url, destinationUri);
      if (downloadRes.status !== 200 && downloadRes.status !== 304) {
        throw new Error(`Failed to load image (Status ${downloadRes.status})`);
      }
      localUri = downloadRes.uri;
    }
  }

  if (Platform.OS === "android") {
    try {
      const contentUri = await FileSystem.getContentUriAsync(localUri);
      await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
        data: contentUri,
        flags: 1,
        type: "image/*",
      });
      return localUri;
    } catch (intentErr) {
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(localUri, {
          mimeType: "image/jpeg",
          dialogTitle: "Open image with",
        });
        return localUri;
      }
      throw intentErr;
    }
  }

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(localUri, {
      mimeType: inferMimeType(safeName, undefined, cleanUrl),
      dialogTitle: "Open image",
    });
    return localUri;
  }

  await WebBrowser.openBrowserAsync(url);
  return localUri;
};
