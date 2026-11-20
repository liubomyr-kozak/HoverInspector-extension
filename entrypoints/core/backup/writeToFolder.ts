/** Writes into a folder the user picked; used by the background, which cannot make a download without a blob URL */

function isNotFound(error: unknown): boolean {
  return error instanceof DOMException && error.name === "NotFoundError";
}

async function exists(folder: FileSystemDirectoryHandle, name: string): Promise<boolean> {
  try {
    await folder.getFileHandle(name);
    return true;
  } catch (error) {
    if (isNotFound(error)) return false;
    throw error;
  }
}

/** "backup.json" → "backup (1).json" when the name is taken, like the browser's own downloads */
export async function uniqueFileName(folder: FileSystemDirectoryHandle, name: string): Promise<string> {
  if (!(await exists(folder, name))) return name;
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const extension = dot > 0 ? name.slice(dot) : "";
  for (let index = 1; ; index += 1) {
    const candidate = `${base} (${index})${extension}`;
    if (!(await exists(folder, candidate))) return candidate;
  }
}

/**
 * Saves the text as a file in the folder and returns the file name used. The write goes to a temporary
 * copy that replaces the file on close, so a failed save leaves the previous backup intact.
 *
 * @param overwrite - Replace an existing file instead of choosing a free name
 */
export async function writeTextToFolder(
  folder: FileSystemDirectoryHandle,
  name: string,
  text: string,
  overwrite: boolean,
): Promise<string> {
  const fileName = overwrite ? name : await uniqueFileName(folder, name);
  const file = await folder.getFileHandle(fileName, { create: true });
  const writable = await file.createWritable();
  try {
    await writable.write(text);
  } catch (error) {
    await writable.abort().catch(() => undefined);
    throw error;
  }
  await writable.close();
  return fileName;
}
