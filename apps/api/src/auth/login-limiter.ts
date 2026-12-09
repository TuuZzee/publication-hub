import { Injectable } from "@nestjs/common";
import { ApiError } from "../errors/api-error.ts";

const capacity = 5;
const windowMs = 60_000;

@Injectable()
export class LoginLimiter {
  private window = { expires: 0, attempts: 0 };
  private active = 0;

  /** Reserve capacity before hashing so simultaneous attempts cannot exceed the limit. */
  reserve(now = performance.now()) {
    if (now >= this.window.expires) this.window = { expires: now + windowMs, attempts: 0 };
    const window = this.window;
    if (window.attempts >= capacity || this.active >= capacity) throw new ApiError("RATE_LIMITED");
    window.attempts++;
    this.active++;
    return (succeeded: boolean) => {
      this.active--;
      if (succeeded) window.attempts--;
    };
  }
}
