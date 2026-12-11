// Underground, nothing of the scene's light reaches a surface: what the sun, the sky's fill and the environment made of the colour is dropped, and only the glow is kept (the torch's beam is added to the glow by the town's plugin, `FLASH_CODE`). Runs after the town's plugin at the final composition; `caveC` keeps the result for `caveClear.wgsl`.
color=townGlowC*material.townGlow;caveC=color;
