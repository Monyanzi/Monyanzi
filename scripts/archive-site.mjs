import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const ARCHIVE_DIR = path.join(ROOT, "archive");
const DATE_STAMP = new Date().toISOString().slice(0, 10);
const ARCHIVE_NAME = `site-backup-${DATE_STAMP}.zip`;
const ARCHIVE_PATH = path.join(ARCHIVE_DIR, ARCHIVE_NAME);
const STAGING_DIR = path.join(ARCHIVE_DIR, `.staging-${Date.now()}`);
const SHOULD_PRUNE = process.argv.includes("--prune");

/**
 * Exact files and directories to snapshot into the archive so the full site
 * can be restored cleanly later.
 */
const SNAPSHOT_TARGETS = [
  // Media & static assets (will be pruned from active tree when --prune is set)
  "src/assets",
  "public/audio",
  "public/social-share.png",
  "public/sitemap.xml",

  // Inactive legacy site source code & data (will be pruned)
  "src/pages",
  "src/components",
  "src/data",
  "src/utils",
  "src/config",
  "scripts/generate-sitemap.mjs",
  "scripts/verify-article-data-sync.mjs",
  "tests/cleanup-guardrails.test.mjs",
  "tests/seo-content-guardrails.test.mjs",
  "tests/seo-route-integrity.test.mjs",
  "tests/ship-readiness.test.mjs",
  "tests/ui-smoke-playwright.py",

  // Root entry / config snapshots (kept in repo and replaced by decommissioned versions)
  "src/App.tsx",
  "src/index.css",
  "src/main.tsx",
  "public/robots.txt",
  "index.html",
  "package.json",
  "vercel.json",
  "DESIGN.md",
];

/**
 * Subset of SNAPSHOT_TARGETS that should be deleted from the active workspace
 * when --prune is passed, guaranteeing zero duplicate assets and zero dead legacy files.
 */
const PRUNE_TARGETS = [
  "src/assets",
  "public/audio",
  "public/social-share.png",
  "public/sitemap.xml",
  "src/pages",
  "src/components",
  "src/data",
  "src/utils",
  "src/config",
  "scripts/generate-sitemap.mjs",
  "scripts/verify-article-data-sync.mjs",
  "tests/cleanup-guardrails.test.mjs",
  "tests/seo-content-guardrails.test.mjs",
  "tests/seo-route-integrity.test.mjs",
  "tests/ship-readiness.test.mjs",
  "tests/ui-smoke-playwright.py",
];

function walkFiles(targetPath) {
  const full = path.join(ROOT, targetPath);
  if (!fs.existsSync(full)) return [];
  const stat = fs.statSync(full);
  if (stat.isFile()) return [targetPath.replace(/\\/g, "/")];
  const results = [];
  for (const entry of fs.readdirSync(full)) {
    const childRel = path.join(targetPath, entry).replace(/\\/g, "/");
    results.push(...walkFiles(childRel));
  }
  return results;
}

function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function getGitCommit() {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

function createZipWindows(sourceDir, destZip) {
  if (fs.existsSync(destZip)) fs.rmSync(destZip, { force: true });
  const psScript = `
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::CreateFromDirectory($env:ARCHIVE_SRC_DIR, $env:ARCHIVE_DEST_ZIP, [System.IO.Compression.CompressionLevel]::Optimal, $false)
  `;
  execFileSync("powershell", ["-NoProfile", "-Command", psScript], {
    stdio: "inherit",
    env: {
      ...process.env,
      ARCHIVE_SRC_DIR: sourceDir,
      ARCHIVE_DEST_ZIP: destZip,
    },
  });
}

function verifyZipWindows(zipPath, expectedEntries) {
  const psScript = `
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [System.IO.Compression.ZipFile]::OpenRead($env:ARCHIVE_VERIFY_ZIP)
    try {
      $sha = [System.Security.Cryptography.SHA256]::Create()
      foreach ($entry in $zip.Entries) {
        if ($entry.FullName.EndsWith('/')) { continue }
        $stream = $entry.Open()
        try {
          $hashBytes = $sha.ComputeHash($stream)
          $hex = ([System.BitConverter]::ToString($hashBytes) -replace '-', '').ToLowerInvariant()
          Write-Output ($entry.FullName.Replace('\\', '/') + "|" + $entry.Length + "|" + $hex)
        } finally {
          $stream.Dispose()
        }
      }
    } finally {
      $zip.Dispose()
    }
  `;
  const output = execFileSync("powershell", ["-NoProfile", "-Command", psScript], {
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
    env: {
      ...process.env,
      ARCHIVE_VERIFY_ZIP: zipPath,
    },
  });

  const zipMap = new Map();
  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const [relPath, sizeStr, hash] = trimmed.split("|");
    zipMap.set(relPath, { size: Number(sizeStr), sha256: hash });
  }

  for (const item of expectedEntries) {
    const found = zipMap.get(item.path);
    if (!found) {
      throw new Error(`Archive verification failed: missing entry ${item.path}`);
    }
    if (found.size !== item.size || found.sha256 !== item.sha256) {
      throw new Error(`Archive verification failed: checksum mismatch for ${item.path}`);
    }
  }

  if (!zipMap.has("MANIFEST.json")) {
    throw new Error("Archive verification failed: missing MANIFEST.json");
  }

  return zipMap.size;
}

function main() {
  const allRelPaths = [...new Set(SNAPSHOT_TARGETS.flatMap(walkFiles))].sort();
  if (allRelPaths.length === 0) {
    throw new Error("No files found to archive.");
  }

  fs.mkdirSync(ARCHIVE_DIR, { recursive: true });
  fs.mkdirSync(STAGING_DIR, { recursive: true });

  const entries = [];
  let totalBytes = 0;

  try {
    for (const relPath of allRelPaths) {
      const srcPath = path.join(ROOT, relPath);
      const destPath = path.join(STAGING_DIR, relPath);
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.copyFileSync(srcPath, destPath);
      const stat = fs.statSync(srcPath);
      totalBytes += stat.size;
      entries.push({
        path: relPath,
        size: stat.size,
        sha256: sha256File(srcPath),
      });
    }

    const manifest = {
      createdAt: new Date().toISOString(),
      gitCommit: getGitCommit(),
      archiveName: ARCHIVE_NAME,
      fileCount: entries.length,
      totalBytes,
      files: entries,
    };

    fs.writeFileSync(
      path.join(STAGING_DIR, "MANIFEST.json"),
      JSON.stringify(manifest, null, 2) + "\n",
      "utf8",
    );

    console.log(`Compressing ${entries.length} files (${(totalBytes / (1024 * 1024)).toFixed(2)} MB)...`);
    createZipWindows(STAGING_DIR, ARCHIVE_PATH);

    const verifiedCount = verifyZipWindows(ARCHIVE_PATH, entries);
    const zipSize = fs.statSync(ARCHIVE_PATH).size;
    console.log(
      `Verified ${verifiedCount} entries in archive/${ARCHIVE_NAME} (${(zipSize / (1024 * 1024)).toFixed(2)} MB).`,
    );
  } finally {
    if (fs.existsSync(STAGING_DIR)) {
      fs.rmSync(STAGING_DIR, { recursive: true, force: true });
    }
  }

  if (SHOULD_PRUNE) {
    let prunedCount = 0;
    for (const target of PRUNE_TARGETS) {
      const full = path.join(ROOT, target);
      if (fs.existsSync(full)) {
        fs.rmSync(full, { recursive: true, force: true });
        prunedCount += 1;
        console.log(`Pruned: ${target}`);
      }
    }
    console.log(`Pruning complete (${prunedCount} targets removed; zero asset duplication).`);
  }
}

main();
