import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import path, { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Ensures a required source path exists before assembling the standalone bundle.
 * @param {string} targetPath
 * @param {string} description
 * @returns {void}
 */
function assertExists(targetPath, description) {
  if (!existsSync(targetPath)) {
    throw new Error(`Missing required ${description} at "${targetPath}". Run "npm run build" first.`)
  }
}

/**
 * Normalizes path separators to forward slashes for cross-platform path comparisons.
 * @param {string} filePath
 * @returns {string}
 */
function toPosixPath(filePath) {
  return filePath.split(path.sep).join('/')
}

/**
 * Assembles a self-contained Node.js standalone deployment bundle in `outputDir`.
 * Explicitly excludes private `config/app.config.json` so local credentials are never packaged.
 *
 * @param {string} sourceRoot
 * @param {string} outputDir
 * @returns {void}
 */
export function assembleStandaloneBundle(sourceRoot, outputDir) {
  const resolvedSource = resolve(sourceRoot)
  const resolvedOutput = resolve(outputDir)

  const standaloneDir = join(resolvedSource, '.next', 'standalone')
  const staticDir = join(resolvedSource, '.next', 'static')
  const publicDir = join(resolvedSource, 'public')
  const configExampleFile = join(resolvedSource, 'config', 'app.config.example.json')
  const sqlInitFile = join(resolvedSource, 'sql', 'init.sql')
  const pm2ConfigFile = join(resolvedSource, 'ecosystem.config.cjs')

  assertExists(standaloneDir, 'Next.js standalone directory (.next/standalone)')
  assertExists(staticDir, 'Next.js static assets (.next/static)')
  assertExists(configExampleFile, 'config template (config/app.config.example.json)')
  assertExists(sqlInitFile, 'PostgreSQL init script (sql/init.sql)')
  assertExists(pm2ConfigFile, 'PM2 ecosystem config (ecosystem.config.cjs)')

  rmSync(resolvedOutput, { recursive: true, force: true })
  mkdirSync(resolvedOutput, { recursive: true })

  const privateConfigInsideStandalone = toPosixPath(join(standaloneDir, 'config', 'app.config.json'))

  cpSync(standaloneDir, resolvedOutput, {
    recursive: true,
    filter: (srcPath) => toPosixPath(resolve(srcPath)) !== privateConfigInsideStandalone,
  })

  const outputStaticDir = join(resolvedOutput, '.next', 'static')
  mkdirSync(join(resolvedOutput, '.next'), { recursive: true })
  cpSync(staticDir, outputStaticDir, { recursive: true })

  if (existsSync(publicDir)) {
    cpSync(publicDir, join(resolvedOutput, 'public'), { recursive: true })
  }

  const outputConfigDir = join(resolvedOutput, 'config')
  mkdirSync(outputConfigDir, { recursive: true })
  cpSync(configExampleFile, join(outputConfigDir, 'app.config.example.json'))

  // Defense in depth: guarantee private runtime credentials never remain in outputDir
  rmSync(join(outputConfigDir, 'app.config.json'), { force: true })

  const outputSqlDir = join(resolvedOutput, 'sql')
  mkdirSync(outputSqlDir, { recursive: true })
  cpSync(sqlInitFile, join(outputSqlDir, 'init.sql'))

  cpSync(pm2ConfigFile, join(resolvedOutput, 'ecosystem.config.cjs'))
}

const isMainModule =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isMainModule) {
  const projectRoot = process.cwd()
  const outputDir = join(projectRoot, 'dist-standalone')
  assembleStandaloneBundle(projectRoot, outputDir)
  console.log(`Standalone deployment bundle ready: ${outputDir}`)
}
