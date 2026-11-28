#!/usr/bin/env node
/*
 * 加密文章封包脚本（Hugo Protected Leaf Bundle）
 *
 * 流程：
 *   1. 读取 Hugo 构建产物（默认 ./public）
 *   2. 找出 front matter 中带 `password:` 的文章
 *   3. 把正文 HTML + 同目录静态资源打包，PBKDF2 + AES-256-GCM 加密成 protected-content.plb
 *   4. 移除外壳中内嵌的明文，删除明文资源
 *   5. 校验没有明文残留
 *
 * 用法：
 *   HUGO_PROTECT_PLAINTEXT=1 hugo --minify
 *   node scripts/protect.mjs
 *
 * 注意：Hugo 构建时必须设置 HUGO_PROTECT_PLAINTEXT=1，否则页面只输出解锁外壳。
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { webcrypto } from "node:crypto";

const subtle = (globalThis.crypto ?? webcrypto).subtle;

const ITERATIONS = 310000;
const AAD_PREFIX = "hugo-protected:v1:";
const PAYLOAD_NAME = "protected-content.plb";

const publicDir = path.resolve(process.env.PUBLIC_DIR || "public");
const contentDir = path.resolve(process.env.CONTENT_DIR || "content");

const MIME = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".zip": "application/zip",
  ".txt": "text/plain;charset=utf-8",
  ".json": "application/json",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".wav": "audio/wav",
};

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") field += ch;
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function readFrontMatter(file) {
  const text = fs.readFileSync(file, "utf8");
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return null;
  return match[1];
}

function readPassword(frontMatter) {
  const line = frontMatter.match(/^password:[ \t]*(.+)$/m);
  if (!line) return null;
  let value = line[1].trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1);
  }
  return value.length ? value : null;
}

function collectFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...collectFiles(full));
    else if (entry.name !== "index.html" && !entry.name.endsWith(".plb")) files.push(full);
  }
  return files;
}

function u32(value) {
  const buf = Buffer.alloc(4);
  buf.writeUInt32BE(value >>> 0, 0);
  return buf;
}

async function packAndEncrypt({ html, files, password, route }) {
  const htmlBuf = Buffer.from(html, "utf8");
  const manifest = { html: { offset: 0, length: htmlBuf.length }, files: [] };

  let cursor = htmlBuf.length;
  const chunks = [];
  for (const file of files) {
    const data = fs.readFileSync(file.full);
    const name = file.name;
    manifest.files.push({
      name,
      url: file.url,
      mime: MIME[path.extname(name).toLowerCase()] || "application/octet-stream",
      offset: cursor,
      length: data.length,
    });
    chunks.push(data);
    cursor += data.length;
  }

  const manifestBuf = Buffer.from(JSON.stringify(manifest), "utf8");
  const plaintext = Buffer.concat([u32(manifestBuf.length), manifestBuf, htmlBuf, ...chunks]);

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = new TextEncoder().encode(AAD_PREFIX + route);

  const baseKey = await subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  const key = await subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"]
  );
  const ciphertext = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, key, plaintext));

  const header = {
    v: 1,
    kdf: "PBKDF2-SHA256",
    iter: ITERATIONS,
    salt: Buffer.from(salt).toString("base64"),
    iv: Buffer.from(iv).toString("base64"),
    route,
  };
  const headerBuf = Buffer.from(JSON.stringify(header), "utf8");

  return Buffer.concat([Buffer.from("PLB1"), u32(headerBuf.length), headerBuf, Buffer.from(ciphertext)]);
}

async function main() {
  if (!fs.existsSync(publicDir)) fail(`构建目录不存在：${publicDir}`);

  const list = execFileSync("hugo", ["list", "all"], { encoding: "utf8" });
  const rows = parseCsv(list.trim());
  const header = rows.shift();
  const indexOf = (name) => header.indexOf(name);
  const pathIdx = indexOf("path");
  const permalinkIdx = indexOf("permalink");

  const pages = rows
    .filter((row) => row[pathIdx] && row[pathIdx].endsWith(".md"))
    .map((row) => ({
      source: path.resolve(row[pathIdx]),
      permalink: row[permalinkIdx],
    }))
    .filter((row) => row.source.startsWith(contentDir) && fs.existsSync(row.source));

  const sealed = [];
  for (const page of pages) {
    const frontMatter = readFrontMatter(page.source);
    if (!frontMatter) continue;
    const password = readPassword(frontMatter);
    if (!password) continue;
    if (!page.permalink) fail(`${path.relative(contentDir, page.source)} 无法获取 permalink`);

    const route = new URL(page.permalink).pathname;
    const outDir = path.join(publicDir, route);
    const indexPath = path.join(outDir, "index.html");
    if (!fs.existsSync(indexPath)) fail(`未找到构建输出：${indexPath}`);

    let html = fs.readFileSync(indexPath, "utf8");
    const marker = html.match(/<protected-plaintext[^>]*>([\s\S]*?)<\/protected-plaintext>/);
    if (!marker) {
      fail(
        `${route} 中找不到明文内容。请用 HUGO_PROTECT_PLAINTEXT=1 重新构建后再执行封包。`
      );
    }
    const plaintextHtml = marker[1];

    const files = collectFiles(outDir).map((full) => ({
      full,
      name: path.relative(outDir, full).split(path.sep).join("/"),
      url: route + path.relative(outDir, full).split(path.sep).join("/"),
    }));

    const payload = await packAndEncrypt({
      html: plaintextHtml,
      files,
      password,
      route,
    });

    const payloadPath = path.join(outDir, PAYLOAD_NAME);
    const tmp = `${payloadPath}.tmp`;
    fs.writeFileSync(tmp, payload);
    fs.renameSync(tmp, payloadPath);

    // 移除外壳中内嵌的明文，并把状态切到 sealed
    html = html.replace(/<protected-plaintext[^>]*>[\s\S]*?<\/protected-plaintext>/, "");
    html = html.replace(/data-state=("?)plain\1/g, 'data-state="sealed"');
    fs.writeFileSync(indexPath, html);

    for (const file of files) fs.rmSync(file.full, { force: true });
    for (const dir of new Set(files.map((f) => path.dirname(f.full)))) {
      try {
        if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
      } catch {}
    }

    sealed.push({
      route,
      files: files.length,
      bytes: payload.length,
      passwordLength: password.length,
    });
  }

  // 校验：不能有明文残留
  for (const item of sealed) {
    const outDir = path.join(publicDir, item.route);
    const html = fs.readFileSync(path.join(outDir, "index.html"), "utf8");
    if (html.includes("protected-plaintext")) fail(`${item.route} 仍残留明文节点`);
    const leftovers = collectFiles(outDir);
    if (leftovers.length) fail(`${item.route} 仍残留未加密资源：${leftovers.map((f) => path.basename(f)).join(", ")}`);
    if (!fs.existsSync(path.join(outDir, PAYLOAD_NAME))) fail(`${item.route} 缺少加密载荷`);
  }

  if (!sealed.length) {
    console.log("• 没有需要加密的文章");
    return;
  }

  console.log(`✓ 已加密 ${sealed.length} 篇文章：`);
  for (const item of sealed) {
    console.log(
      `  - ${item.route}  资源 ${item.files} 个  payload ${(item.bytes / 1024).toFixed(1)} KB  password ${item.passwordLength} 字符`
    );
  }
}

main().catch((err) => fail(err && err.stack ? err.stack : String(err)));
