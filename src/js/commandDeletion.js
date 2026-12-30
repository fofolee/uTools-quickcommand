// Coalesce synchronous calls from the same UI action. A second action waits
// for the preceding one so neither can remove a newly imported replacement.
export function deletionQueue(removeBatch) {
  let pending;
  let tail = Promise.resolve();
  return (code, command) => {
    if (!pending) {
      const entries = new Map();
      const result = tail.then(() => {
        pending = null;
        return removeBatch(entries);
      });
      tail = result.catch(() => {});
      pending = { entries, result };
    }
    pending.entries.set(code, command);
    return pending.result;
  };
}
