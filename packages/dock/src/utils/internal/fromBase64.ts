/** `null` when it is no base64. */
export const fromBase64 = (text: string) => {
  try {
    return Uint8Array.from(atob(text), (sign) => sign.charCodeAt(0));
  } catch {
    return null;
  }
};
