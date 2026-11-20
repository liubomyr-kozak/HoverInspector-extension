import { isBlobUrlRequest } from "@entrypoints/core/backup/autoSave";
import type { BlobUrlResponse } from "@entrypoints/core/backup/autoSave";

// Offscreen document for backup auto-save: Chrome's service worker cannot create blob URLs, this page can.
// The background closes the document after the download, which revokes the URL.
chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  if (!isBlobUrlRequest(message) || sender.id !== chrome.runtime.id) return;
  const response: BlobUrlResponse = {
    url: URL.createObjectURL(new Blob([message.json], { type: "application/json" })),
  };
  sendResponse(response);
});
