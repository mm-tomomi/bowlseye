// The game talks to a session, never to the network directly.
//
// A session carries three things between players:
//   aim    - the active player's live aim (x, z, angle, power, spin) so everyone else's
//            camera can sit behind their ball
//   throw  - the final throw params; physics is deterministic, so every client replays it
//   state  - the match object from core/match.js (plain JSON)
//
// LocalSession is hot-seat / vs CPU: nothing leaves the browser. An online session
// (room code + invite link, 2-6 players) implements the same three calls.
export class LocalSession {
  constructor() {
    this.local = true;
  }
  isLocal() {
    return true; // every seat is controlled from this browser
  }
  sendAim() {}
  sendThrow() {}
  sendState() {}
  close() {}
}
