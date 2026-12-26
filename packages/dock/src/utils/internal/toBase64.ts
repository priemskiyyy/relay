export const toBase64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes));
