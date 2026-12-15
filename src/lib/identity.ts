export function makePublicId(): string {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return String(100000 + (bytes[0] % 900000));
}
export function detectPlatform() {
  const ua = navigator.userAgent;
  const isWindows = /Windows NT/i.test(ua);
  const architecture = /arm|aarch64/i.test(ua) ? "ARM" : /x86_64|Win64|x64/i.test(ua) ? "x64" : "Unknown";
  const os = isWindows ? "Windows" : /Mac OS/i.test(ua) ? "macOS" : /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iOS" : /Linux/i.test(ua) ? "Linux" : "Unknown OS";
  return { os, architecture, healthy: isWindows };
}