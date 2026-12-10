import * as C from '../engine-core/index.ts';
console.log(C.COMMAND_NAMES.join(' '));
const cmds: any[] = (C as any).listCommands ? (C as any).listCommands() : [];
console.log(JSON.stringify(cmds.slice(0, 3)).slice(0, 600));
