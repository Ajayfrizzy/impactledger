// One-shot, explicitly matched faults. No timer, retry, or production hook is involved.
export function faultPlan() {
  const pending = [];
  const calls = [];
  return {
    calls,
    add(stage, effect, matches = () => true) {
      pending.push({ stage, effect, matches });
    },
    get pending() {
      return pending.length;
    },
    async hit(stage, context = {}) {
      calls.push({ stage, context });
      const index = pending.findIndex((fault) => fault.stage === stage && fault.matches(context));
      if (index < 0) return;
      const [fault] = pending.splice(index, 1);
      if (fault.effect instanceof Error) throw fault.effect;
      return fault.effect(context);
    },
  };
}

export function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

// Wrap the existing repository: unmatched operations delegate with their original receiver.
// Useful for invalid page responses and cursor-specific failures without altering SDK semantics.
export function repositoryFaults(repository) {
  const faults = faultPlan();
  const overrides = new Map();
  const proxy = new Proxy(repository, {
    get(target, key) {
      if (typeof target[key] !== 'function') return target[key];
      return async (...args) => {
        await faults.hit(String(key), { args });
        const queue = overrides.get(key);
        if (queue?.length) return structuredClone(queue.shift());
        return target[key](...args);
      };
    },
  });
  return {
    repository: proxy,
    faults,
    respondNext(method, value) {
      const queue = overrides.get(method) ?? [];
      queue.push(value);
      overrides.set(method, queue);
    },
  };
}
