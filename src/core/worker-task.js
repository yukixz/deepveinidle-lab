/** Own one module worker. A closed task ignores even already queued events. */
export function startWorkerTask(url, input, onMessage, onError, WorkerClass = Worker) {
  const worker = new WorkerClass(url, { type: 'module' });
  let closed = false;
  function terminate() {
    if (closed) return;
    closed = true;
    worker.terminate();
  }
  worker.onmessage = ({ data }) => {
    if (closed) return;
    if (data.done || data.error) terminate();
    onMessage(data);
  };
  worker.onerror = (event) => {
    if (closed) return;
    terminate();
    onError(event);
  };
  try {
    worker.postMessage(input);
  } catch (error) {
    terminate();
    throw error;
  }
  return { terminate };
}
