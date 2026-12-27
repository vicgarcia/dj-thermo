// the dj-thermo command's entry, built to out/main/cli.js. it runs in plain node or in the app's
// own electron with ELECTRON_RUN_AS_NODE=1, so it must never import electron

import { run } from './run.ts'

// exitCode rather than exit(), which can cut off output still going down a pipe
process.exitCode = await run(process.argv.slice(2), {
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
})
