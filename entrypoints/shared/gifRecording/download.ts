/**
 * Saves GIF bytes through a temporary `<a download>`: the browser puts the file into Downloads, which needs no
 * `downloads` permission. The link is not kept in the page and the object URL is revoked right after.
 */
export function downloadGif(bytes: Uint8Array, filename: string) {
  const blob = new Blob([bytes], { type: "image/gif" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // The download starts on click; the URL is not needed after that
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
