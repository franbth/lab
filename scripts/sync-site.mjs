import { cpSync, rmSync } from "node:fs"

rmSync("site", { recursive: true, force: true })
cpSync("dist", "site", { recursive: true })
