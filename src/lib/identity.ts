export function makePublicId(): string {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return String(100000 + (bytes[0] % 900000));
}

export function detectPlatform() {
  const ua = navigator.userAgent || "";
  const architecture = /arm|aarch64/i.test(ua) ? "ARM" : /x86_64|Win64|x64|WOW64/i.test(ua) ? "x64" : /i686|i386|x86/i.test(ua) ? "x86" : "Universal";
  const os = /Windows NT/i.test(ua) ? "Windows" : /Mac OS|Macintosh/i.test(ua) ? "macOS" : /Android/i.test(ua) ? "Android" : /iPhone|iPad|iPod/i.test(ua) ? "iOS" : /Linux/i.test(ua) ? "Linux" : "Other";
  return { os, architecture, compatible: true, hasMicrophoneApi: typeof navigator.mediaDevices?.getUserMedia === "function", secureContext: window.isSecureContext };
}
