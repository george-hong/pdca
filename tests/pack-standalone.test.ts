import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { assembleStandaloneBundle } from '../scripts/pack-standalone.mjs'

function writeFixtureFile(rootDir: string, relativePath: string, content: string): void {
  const fullPath = join(rootDir, relativePath)
  mkdirSync(join(fullPath, '..'), { recursive: true })
  writeFileSync(fullPath, content, 'utf-8')
}

describe('assembleStandaloneBundle', () => {
  const createdDirs: string[] = []

  afterEach(() => {
    while (createdDirs.length > 0) {
      const dir = createdDirs.pop()
      if (dir) {
        rmSync(dir, { recursive: true, force: true })
      }
    }
  })

  function createTempRoot(prefix: string): string {
    const dir = mkdtempSync(join(tmpdir(), prefix))
    createdDirs.push(dir)
    return dir
  }

  it('assembles standalone artifacts, static assets, public, config example, sql, and pm2 config while excluding private app.config.json', () => {
    const sourceRoot = createTempRoot('pdca-pack-src-')
    const outputDir = createTempRoot('pdca-pack-out-')

    // Pre-populate stale files in outputDir to confirm clean rebuild
    writeFixtureFile(outputDir, 'stale.txt', 'old-artifact')
    writeFixtureFile(outputDir, 'config/app.config.json', '{"stale":true}')

    // Mock Next.js standalone output (including a leaked private config inside standalone)
    writeFixtureFile(sourceRoot, '.next/standalone/server.js', 'console.log("standalone server")')
    writeFixtureFile(sourceRoot, '.next/standalone/package.json', '{"name":"pdca-personal-workspace"}')
    writeFixtureFile(sourceRoot, '.next/standalone/node_modules/next/package.json', '{"name":"next"}')
    writeFixtureFile(
      sourceRoot,
      '.next/standalone/config/app.config.json',
      '{"database":{"password":"leaked-dev-password"}}'
    )

    // Mock static assets and optional public directory
    writeFixtureFile(sourceRoot, '.next/static/chunks/main.js', 'window.__NEXT_DATA__ = {}')
    writeFixtureFile(sourceRoot, 'public/favicon.ico', 'ico-bytes')

    // Mock runtime config example, private config, sql, and PM2 config
    writeFixtureFile(sourceRoot, 'config/app.config.example.json', '{"database":{"password":"your_pg_password"}}')
    writeFixtureFile(sourceRoot, 'config/app.config.json', '{"database":{"password":"secret-dev-password"}}')
    writeFixtureFile(sourceRoot, 'sql/init.sql', 'CREATE TABLE IF NOT EXISTS tasks (id VARCHAR(64) PRIMARY KEY);')
    writeFixtureFile(sourceRoot, 'ecosystem.config.cjs', "module.exports = { apps: [{ name: 'pdca-workspace' }] }")

    assembleStandaloneBundle(sourceRoot, outputDir)

    expect(existsSync(join(outputDir, 'stale.txt'))).toBe(false)
    expect(readFileSync(join(outputDir, 'server.js'), 'utf-8')).toBe('console.log("standalone server")')
    expect(readFileSync(join(outputDir, 'package.json'), 'utf-8')).toBe('{"name":"pdca-personal-workspace"}')
    expect(readFileSync(join(outputDir, 'node_modules/next/package.json'), 'utf-8')).toBe('{"name":"next"}')
    expect(readFileSync(join(outputDir, '.next/static/chunks/main.js'), 'utf-8')).toBe('window.__NEXT_DATA__ = {}')
    expect(readFileSync(join(outputDir, 'public/favicon.ico'), 'utf-8')).toBe('ico-bytes')
    expect(readFileSync(join(outputDir, 'config/app.config.example.json'), 'utf-8')).toBe(
      '{"database":{"password":"your_pg_password"}}'
    )
    expect(readFileSync(join(outputDir, 'sql/init.sql'), 'utf-8')).toBe(
      'CREATE TABLE IF NOT EXISTS tasks (id VARCHAR(64) PRIMARY KEY);'
    )
    expect(readFileSync(join(outputDir, 'ecosystem.config.cjs'), 'utf-8')).toBe(
      "module.exports = { apps: [{ name: 'pdca-workspace' }] }"
    )

    // Critical security check: private config/app.config.json must NEVER enter the release bundle
    expect(existsSync(join(outputDir, 'config/app.config.json'))).toBe(false)
  })

  it('assembles bundle when optional public directory is absent and throws if .next/standalone is missing', () => {
    const sourceRoot = createTempRoot('pdca-pack-nopub-src-')
    const outputDir = createTempRoot('pdca-pack-nopub-out-')

    expect(() => assembleStandaloneBundle(sourceRoot, outputDir)).toThrow(/standalone/i)

    writeFixtureFile(sourceRoot, '.next/standalone/server.js', 'console.log("ok")')
    writeFixtureFile(sourceRoot, '.next/standalone/package.json', '{}')
    writeFixtureFile(sourceRoot, '.next/static/css/app.css', 'body{}')
    writeFixtureFile(sourceRoot, 'config/app.config.example.json', '{}')
    writeFixtureFile(sourceRoot, 'sql/init.sql', 'SELECT 1;')
    writeFixtureFile(sourceRoot, 'ecosystem.config.cjs', 'module.exports = {}')

    assembleStandaloneBundle(sourceRoot, outputDir)

    expect(existsSync(join(outputDir, 'server.js'))).toBe(true)
    expect(existsSync(join(outputDir, 'public'))).toBe(false)
    expect(existsSync(join(outputDir, 'config/app.config.json'))).toBe(false)
  })
})
