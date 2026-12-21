/**
 * A parked vehicle's pose on a slope: the plane through the ground under its four wheels, so it leans with the hill instead of standing level
 * (a level truck on a 10 percent slope sinks two wheels into the ground and hovers over the other two). Pure; the renderer applies it.
 */
export interface VehiclePose {
  /** Height of the vehicle's origin (the wheel bottoms are on local y = 0). */
  y: number;
  /** Rotation about local x (nose up is negative, three.js YXZ order). */
  pitch: number;
  /** Rotation about local z. */
  roll: number;
  /** Largest gap (u) from a wheel's bottom to the ground after the fit: positive is hovering. Never negative: no wheel is inside the ground. */
  hover: number;
}

/** Wheel contact points of a vehicle of this size: the corners of its wheelbase, a little in from the body. */
export function wheelBase(w: number, l: number): { hx: number; hz: number } { return { hx: w / 2 - 0.02, hz: l * 0.32 }; }

/**
 * `ground(x, z)` is the terrain height; (x, z, rot) the origin and heading (local +z is the nose, world x = x + cos(rot) lx + sin(rot) lz);
 * `hx`, `hz` the wheel offsets. The tilt is limited (`limit` radians) so a steep pitch never stands a vehicle on end; the origin is lifted until
 * no wheel is below the ground.
 */
export function fitVehiclePose(ground: (x: number, z: number) => number, x: number, z: number, rot: number, hx: number, hz: number, limit = 0.28): VehiclePose {
  const c = Math.cos(rot), s = Math.sin(rot);
  const at = (lx: number, lz: number) => ground(x + c * lx + s * lz, z - s * lx + c * lz);
  const fl = at(hx, hz), fr = at(-hx, hz), bl = at(hx, -hz), br = at(-hx, -hz);
  const slopeZ = ((fl + fr) - (bl + br)) / 2 / (2 * hz);         // rise per unit forward
  const slopeX = ((fl + bl) - (fr + br)) / 2 / (2 * hx);         // rise per unit toward local +x
  const clamp = (v: number) => Math.max(-limit, Math.min(limit, v));
  const pitch = -clamp(Math.atan(slopeZ)) || 0, roll = clamp(Math.atan(slopeX));
  // wheel bottoms after the lean, relative to the origin: y = tan(-pitch) lz + tan(roll) lx (small angles, first order in the plane)
  const tz = -Math.tan(pitch), tx = Math.tan(roll);
  const gaps = [[hx, hz, fl], [-hx, hz, fr], [hx, -hz, bl], [-hx, -hz, br]].map(([lx, lz, g]) => g - (tx * lx + tz * lz));
  const y = Math.max(...gaps);
  return { y, pitch, roll, hover: y - Math.min(...gaps) };
}
