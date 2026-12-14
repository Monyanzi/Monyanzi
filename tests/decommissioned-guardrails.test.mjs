import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ARCHIVED_LEGACY_PATHS = [
  "public/audio",
  "public/social-share.png",
  "public/sitemap.xml",
  "src/assets/hero-garage.jpg",
  "src/assets/pawza_preview.jpg",
  "src/assets/insights",
  "src/pages",
  "src/data",
  "src/utils",
  "src/config",
];

function walkFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (fs.statSync(full).isDirectory()) {
      results.push(...walkFiles(full));
    } else {
      results.push(full.replace(/\\/g, "/"));
    }
  }
  return results;
}

test("local backup archive zip exists in archive/ and is hidden from git & Vercel", () => {
  assert.equal(fs.existsSync("archive"), true, "archive/ directory should exist");
  const zips = fs.readdirSync("archive").filter((f) => /^site-backup-.*\.zip$/.test(f));
  assert.ok(zips.length >= 1, "Expected at least one site-backup-*.zip in archive/");

  const gitignore = fs.readFileSync(".gitignore", "utf8");
  const vercelignore = fs.readFileSync(".vercelignore", "utf8");
  assert.match(gitignore, /^archive\/?$/m, ".gitignore must exclude archive/");
  assert.match(vercelignore, /^archive\/?$/m, ".vercelignore must exclude archive/");
});

test("zero legacy assets or inactive site modules are duplicated in the active tree", () => {
  for (const legacyPath of ARCHIVED_LEGACY_PATHS) {
    assert.equal(
      fs.existsSync(legacyPath),
      false,
      `${legacyPath} should be archived and pruned (no duplication)`,
    );
  }
});

test("public/ does not contain any zip archives or legacy audio/media", () => {
  const publicFiles = walkFiles("public");
  for (const file of publicFiles) {
    assert.doesNotMatch(file, /\.zip$/i, `Archive zip must never live inside public/: ${file}`);
    assert.doesNotMatch(file, /\.(m4a|mp3|wav)$/i, `Legacy audio must not remain in public/: ${file}`);
  }
});

test("active app renders only the decommissioned NeonSignStage screen", () => {
  const appSource = fs.readFileSync("src/App.tsx", "utf8");
  assert.match(appSource, /NeonSignStage/);
  assert.doesNotMatch(appSource, /BottomNavigation|CookieConsent|GoogleAnalytics|Insights|Stack/);
});
