/** Browser sessions share one microphone; dictation must never feed live sale tools. */
let owner: symbol | null = null;
export function claimMicrophone(id: symbol) {
  if (owner !== null && owner !== id) return false;
  owner = id;
  return true;
}
export function releaseMicrophone(id: symbol) { if (owner === id) owner = null; }
