import { isIP } from "node:net";
import { Injectable } from "@nestjs/common";
import { ApiError } from "../errors/api-error.ts";

const capacity = 5;
const windowMs = 60_000;
const maxPeers = 256;

interface AttemptWindow {
  expires: number;
  attempts: number;
}

@Injectable()
export class LoginLimiter {
  private readonly peers = new Map<string, AttemptWindow>();
  private shared: AttemptWindow = { expires: 0, attempts: 0 };
  private active = 0;

  /** Reserve capacity before hashing. Only the directly connected peer supplies an address. */
  reserve(remoteAddress: string | undefined, now = performance.now()) {
    if (this.active >= capacity) throw new ApiError("RATE_LIMITED");
    const address = remoteAddress?.replace(/^::ffff:/, "");
    const window = this.windowFor(address, now);
    if (window.attempts >= capacity) throw new ApiError("RATE_LIMITED");

    window.attempts++;
    this.active++;
    return (succeeded: boolean) => {
      this.active--;
      if (succeeded) window.attempts--;
    };
  }

  private windowFor(address: string | undefined, now: number) {
    if (address && isIP(address)) {
      const existing = this.peers.get(address);
      if (existing && existing.expires > now) return existing;

      for (const [key, window] of this.peers) {
        if (window.expires <= now) this.peers.delete(key);
      }
      if (this.peers.size < maxPeers) {
        const window = { expires: now + windowMs, attempts: 0 };
        this.peers.set(address, window);
        return window;
      }
    }

    // Keep existing windows when full. Unknown and excess peers share the overflow budget.
    if (this.shared.expires <= now) this.shared = { expires: now + windowMs, attempts: 0 };
    return this.shared;
  }
}
