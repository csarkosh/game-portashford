/**
 * The church frame: the church laid out in its own axes, so every piece of it is placed by `churchPoint(frame, x, z)` whatever the seed turns the
 * world to. The origin is the tower; `forward` is the unit vector from the tower to church gate 0 (the live game's +z, its front, faces that
 * gate); `right` is the unit vector on the right of the screen for a viewer standing at `tower + forward * 10` looking at the tower.
 *
 * The sign of `right`: the walker's yaw is `atan2(dx, dz)`, so yaw 0 faces +z and a facing is `(sin yaw, cos yaw)` (`views.ts`); the engine's
 * view is left-handed, so facing +z the screen's right is +x, and for a facing `(fx, fz)` it is `(fz, -fx)`. The viewer faces the tower, that is
 * `-forward`, so `right = (-forward.z, forward.x)`. (The stills of the gate side show the church's front facing the viewer with its right hand on the screen's right.) Pure: nothing here draws or moves anything. The frame itself lives in the rules (`wood/world/church.ts`), so the drawing and the walk share one.
 */
export { churchFrame, churchPoint } from "../../wood/world/church.js";
export type { ChurchFrame } from "../../wood/world/church.js";
