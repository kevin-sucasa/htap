import { type ChildProcess, spawn } from "node:child_process"
import { mkdtempSync } from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"

const freePort = () => new Promise<number>((resolve) => {
  const s = createServer().listen(0, "127.0.0.1", () => {
    const { port } = s.address() as { port: number }
    s.close(() => resolve(port))
  })
})

/** Runs the real Blood server on a log file of its own. */
export const startServer = async (app: string, log = join(mkdtempSync(join(tmpdir(), "htap-")), "log")) => {
  const port = await freePort()
  const child: ChildProcess = spawn(join(import.meta.dirname, `../../../bin/${app}-server`), [log, String(port)], { stdio: "ignore" })
  const url = `http://127.0.0.1:${port}`
  for (let i = 0; ; i++) {
    const up = await fetch(url).then(() => true, () => false)
    if (up) break
    if (i > 200 || child.exitCode !== null) throw new Error("the server didn't start")
    await new Promise((r) => setTimeout(r, 25))
  }
  return { log, url, kill: () => new Promise<void>((r) => {
    if (child.exitCode !== null || child.signalCode !== null) return r()
    child.once("exit", () => r())
    child.kill("SIGKILL")
  }) }
}
