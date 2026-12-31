import { Capacitor, registerPlugin } from "@capacitor/core";

const AppFiles = registerPlugin<{
  prepare(options: { data: string }): Promise<void>;
  save(options: { name: string; mime: string }): Promise<{ saved: boolean }>;
}>("AppFiles");

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * S94: hands a file to the user. The Android app opens the system "save as"
 * screen (its WebView can't download), a browser downloads it. Returns false
 * when the user backed out.
 */
export async function saveFile(blob: Blob, name: string): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    if (!Capacitor.isPluginAvailable("AppFiles")) {
      throw new Error("Please update the app first: Settings → Check for updates.");
    }
    await AppFiles.prepare({ data: await toBase64(blob) });
    return (await AppFiles.save({ name, mime: blob.type })).saved;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
