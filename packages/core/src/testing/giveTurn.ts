/** Lets everything else that waits have its turn, such as a timer. It sends a message and sets no timer, because a test may hold those. */
export const giveTurn = () =>
  new Promise<void>((resolve) => {
    const { port1: here, port2: there } = new MessageChannel();

    here.onmessage = () => {
      here.close();
      resolve();
    };

    there.postMessage(null);
  });
