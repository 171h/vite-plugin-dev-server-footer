#!/usr/bin/env node
import { execFileSync, execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const registry = 'https://registry.npmjs.org'
const files = ['package.json', 'CHANGELOG.md']
const groups = {
  feat: '✨ 新增',
  fix: '🐛 修复',
  perf: '⚡ 性能',
  refactor: '♻️ 重构',
  docs: '📚 文档',
  test: '✅ 测试',
  ci: '🔧 持续集成',
  chore: '🔨 杂项',
}

function git(...args) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  }).trim()
}

function run(command) {
  execSync(command, { stdio: 'inherit' })
}

function checkTree() {
  if (git('status', '--porcelain'))
    throw new Error('请先提交或暂存到 stash，确保工作区干净。')
}

function validVersion(version) {
  const match = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-([\w.-]+))?$/.exec(version)
  return match && (!match[1] || match[1].split('.').every(id => /^[a-z0-9-]+$/i.test(id) && !/^0\d/.test(id)))
}

function alreadyPublished(name, version) {
  try {
    execSync(`npm view ${name}@${version} version --json --registry ${registry}`, { stdio: 'pipe' })
    return true
  }
  catch (error) {
    if (/\bE404\b/.test(error.stderr))
      return false
    console.error(`npm 查询失败，尚未修改仓库。请重试：pnpm release ${version}`)
    throw error
  }
}

function changelog(tag, previous) {
  const base = git('describe', '--tags', '--always', '--abbrev=0', '--match', 'v[0-9]*', '--exclude', tag)
  const range = base.startsWith('v')
    ? `${base}..HEAD`
    : 'HEAD'
  const log = git('log', '--no-merges', '--format=%h %s', range, '--')
  const lines = [`## ${tag} - ${new Date().toISOString().slice(0, 10)}`]
  for (const [type, title] of Object.entries(groups)) {
    const entries = []
    for (const line of log.split('\n')) {
      const match = /^(\w+) (\w+)(?:\(([^)]+)\))?!?: (.+)$/.exec(line)
      if (!match || match[2] !== type || (type === 'chore' && match[3] === 'release'))
        continue
      const scope = match[3]
        ? `**${match[3]}**: `
        : ''
      entries.push(`- ${scope}${match[4]} (${match[1]})`)
    }
    if (entries.length)
      lines.push('', `### ${title}`, ...entries)
  }
  if (lines.length === 1)
    lines.push('', '本次发布无符合 Conventional Commits 规范的可记录改动。')
  const [header, ...sections] = previous.split(/^## /m)
  const history = sections.filter(section => section.split(/\s/, 1)[0] !== tag)
  const block = lines.join('\n')
  console.log(`\n变更范围 ${range}\n${block}\n`)
  return `${[
    header.trimEnd(),
    block,
    ...history.map(section => `## ${section.trimEnd()}`),
  ].join('\n\n')}\n`
}

async function plan(pkg, previous) {
  const branch = git('branch', '--show-current')
  if (!branch)
    throw new Error('请先切换到要发布的分支。')
  const tags = git('tag', '--list', 'v[0-9]*', '--sort=-version:refname').split('\n')
  console.log(`${pkg.name}@${pkg.version}  分支 ${branch}\n最近的本地标签：${tags.slice(0, 10).join(' ') || '无'}`)
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const input = rl[Symbol.asyncIterator]()
  async function ask(message) {
    process.stdout.write(message)
    const answer = await input.next()
    if (answer.done)
      throw new Error('输入已结束，取消发布。')
    return answer.value.trim()
  }
  async function confirm(message) {
    return /^y(?:es)?$/i.test(await ask(`${message} [y/N] `))
  }
  try {
    let version = (process.argv[2] || '').replace(/^v/, '')
    while (!validVersion(version)) {
      if (version)
        console.log('请输入有效版本号，例如 0.2.0 或 v0.2.0-beta.1。')
      version = (await ask('目标版本或已有标签：')).replace(/^v/, '')
    }
    const tag = `v${version}`
    const ref = `refs/tags/${tag}`
    const local = tags.includes(tag)
      ? git('rev-parse', ref)
      : ''
    const distTag = version.includes('-')
      ? 'next'
      : 'latest'
    let publish = await confirm(`发布 ${pkg.name}@${version} 到 npm (${distTag})？`)
    if (publish && alreadyPublished(pkg.name, version)) {
      if (!await confirm('该版本已发布，无法覆盖。跳过 npm 并继续更新 Git？标签内容可能与 npm 包不同。'))
        return
      publish = false
    }
    const push = await confirm(`推送分支 ${branch} 和 ${tag} 到 origin？`)
    let remote = ''
    if (push) {
      try {
        remote = git('ls-remote', '--refs', 'origin', ref).split(/\s/)[0]
      }
      catch (error) {
        console.error(`远端标签查询失败，尚未修改仓库。请重试：pnpm release ${version}`)
        throw error
      }
    }
    const content = changelog(tag, previous)
    console.log(`${pkg.version} → ${version}，检查并打包，更新版本和变更日志，必要时提交。`)
    console.log(`本地 ${tag}：${local || '新建'}\n远端 ${tag}：${push
      ? remote || '新建'
      : '不推送'}`)
    console.log(publish
      ? `npm publish → ${registry} (${distTag})`
      : '跳过 npm 发布')
    if ((local || remote) && !await confirm(`确认移除上述旧标签并在发布提交上重建 ${tag}？`))
      return
    if (await confirm('确认执行以上发布计划？')) {
      return {
        pkgName: pkg.name,
        branch,
        version,
        tag,
        ref,
        local,
        remote,
        distTag,
        publish,
        push,
        content,
      }
    }
  }
  finally {
    rl.close()
  }
}

function prepare(pkg, original, release) {
  const { version, tag, content } = release
  const archive = `dist/${pkg.name}-${version}.tgz`
  checkTree()
  try {
    writeFileSync(files[0], `${JSON.stringify({ ...pkg, version }, null, 2)}\n`)
    writeFileSync(files[1], content)
    for (const script of [
      'lint',
      'typecheck',
      'test:run',
      'build',
      'check:package',
    ])
      run(`pnpm run ${script}`)
    run(`pnpm pack --out ${archive}`)
    if (git('status', '--porcelain', '--', ...files))
      git('commit', '--only', '-m', `chore(release): 发布 ${tag}`, '-m', '更新版本号和变更日志。', '--', ...files)
  }
  catch (error) {
    files.forEach((file, index) => writeFileSync(file, original[index]))
    throw error
  }
  return archive
}

function deliver(release, archive) {
  const { ref, tag, local, remote, branch, distTag, publish, push } = release
  const head = git('rev-parse', 'HEAD')
  // 原子替换轻量标签，旧值不符时拒绝覆盖，不留下标签缺失的窗口。
  git('update-ref', ref, head, local)
  console.log(`本地 ${tag} → ${head}，包文件 ${archive}`)
  const upload = `npm publish ./${archive} --registry ${registry} --access public --tag ${distTag}`
  const args = [
    'push',
    '--atomic',
    `--force-with-lease=${ref}:${remote}`,
    'origin',
    `${head}:refs/heads/${branch}`,
    `${head}:${ref}`,
  ]
  const retryPush = `git ${args.map(arg => /^[\w./:=+-]+$/.test(arg)
    ? arg
    : `'${arg.replaceAll('\'', '\'\'')}'`).join(' ')}`
  if (publish) {
    try {
      run(upload)
    }
    catch (error) {
      console.error('npm 上传失败或结果未知。请先查询，只有版本不存在时才重试上传：')
      console.error(`npm view ${release.pkgName}@${release.version} version --registry ${registry}`)
      console.error(upload)
      if (push)
        console.error(`确认 npm 发布成功后再推送：\n${retryPush}`)
      throw error
    }
  }
  if (push) {
    try {
      git(...args)
    }
    catch (error) {
      console.error(`推送失败，请在 PowerShell 中重试，无需重复发布 npm：\n${retryPush}`)
      throw error
    }
  }
}

async function main() {
  checkTree()
  const original = files.map(file => readFileSync(file, 'utf8'))
  const pkg = JSON.parse(original[0])
  if (!/^[a-z0-9-]+$/.test(pkg.name))
    throw new Error('无法识别本仓库的 npm 包名。')
  const release = await plan(pkg, original[1])
  if (!release) {
    console.log('已取消，未修改仓库。')
    return
  }
  let archive
  try {
    archive = prepare(pkg, original, release)
  }
  catch (error) {
    console.error(`准备失败，已保留原版本与变更日志。修复后重试：pnpm release ${release.version}`)
    throw error
  }
  deliver(release, archive)
  console.log(`已完成 ${release.tag} 的发布计划。`)
}

main().catch((error) => {
  console.error(`发布失败：${error.message}`)
  process.exitCode = 1
})
