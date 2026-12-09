/** The engine's olympic coast, as the measuring script needs it. */
import { COVE_Z, bridgeSpansIn, registerOlympic, roadCenterX, roadGradeAt, valleyZAt } from "@csarkosh/engine/sim/olympic";

export { COVE_Z, bridgeSpansIn, registerOlympic, roadGradeAt, valleyZAt };
export const roadCenterXAt = (seed: number, z: number): number => roadCenterX(seed, z);
