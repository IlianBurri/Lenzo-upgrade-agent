// Die eine Wach-Sperre der App (awake.ts)
import { createAwake } from "./awake";
import { invoke } from "./invoke";
export const awake = createAwake((cmd, args) => invoke(cmd, args), localStorage);
