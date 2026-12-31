// UI request coordination only. All gameplay validation stays on the server.
export function statePollDelay(state, hidden = false) {
  if(hidden)return 1000;
  if(!state||state.paused||state.finished||state.depth_v4?.gate)return 250;
  return 50;
}

export function createPostQueue(post, canSend = () => true) {
  let queue = Promise.resolve();
  return function request(path, data, run) {
    // Capture held keys before waiting: a later key-up must follow its key-down.
    const captured = structuredClone(data);
    const task = queue.catch(() => {}).then(() => {
      if (canSend(path)) return post(path, captured, run);
    });
    queue = task;
    return task;
  };
}

export function createStatePoller(load, accept) {
  let flight = null;
  return async function poll({fresh = false} = {}) {
    if (flight) {
      try { await flight; }
      catch (error) {
        // A failed earlier read cannot satisfy a post-action freshness request.
        // Ordinary subscribers still receive the original connection error.
        if (!fresh) throw error;
      }
      if (!fresh) return;
    }
    // Another caller may already have started the required follow-up read.
    if (flight) return flight;
    flight = (async () => accept(await load()))();
    try { return await flight; }
    finally { flight = null; }
  };
}

export function createPauseController(getState, poll, toggle) {
  let queue = Promise.resolve();
  return function setPaused(paused) {
    const task = queue.catch(() => {}).then(async () => {
      await poll({fresh: true});
      const state = getState();
      if (!state || state.depth_v4?.gate || state.finished || state.paused === paused) return;
      await toggle();
      await poll({fresh: true});
      if (getState().paused !== paused) throw new Error('pause state changed');
    });
    queue = task;
    return task;
  };
}

export function createCommandSender(getState, post, makeId = () => crypto.randomUUID()) {
  return async function command(kind, data = {}, revision) {
    const state = getState();
    const envelope = {
      action_id: makeId(), run_id: state.run_id,
      expected_revision: revision === undefined ? (state.depth_v4?.gate ? state.depth_v4.revision : null) : revision,
      day: state.day || 1, command: kind, data: structuredClone(data),
    };
    try { return await post('/v4/command', envelope, envelope.run_id); }
    catch (error) {
      if (error instanceof TypeError) return post('/v4/command', envelope, envelope.run_id);
      throw error;
    }
  };
}

export function createPreviewDraft() {
  let version = 0, approved = null;
  return {
    invalidate() { version++; approved = null; },
    begin(data, revision) { return {version, data: structuredClone(data), revision}; },
    accept(token, ok) {
      if (token.version !== version) return false;
      approved = ok ? token : null;
      return true;
    },
    approved() { return approved && structuredClone(approved); },
  };
}
