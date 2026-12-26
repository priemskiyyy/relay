/** `0.0.0.0` and `::` are every address of this machine. */
const HERE = /^(?:127(?:\.\d{1,3}){3}|0\.0\.0\.0|::1?)$/;

/** Whether this address, and no name, is one of this machine. */
export const isThisMachine = (address: string) => HERE.test(address);
