#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatFindings } from '../src/findings.mjs';
import { resolveContainedPath } from '../src/utils.mjs';

/** Render SARIF, GitHub annotations, text, and step summary from a single JSON check report. */
export function renderActionOutputs({
  resultsPath,
  cwd = process.cwd(),
  sarifFile = '',
  annotations = true,
  stepSummary = true,
  stepSummaryPath = '',
  stdout = (chunk) => process.stdout.write(chunk),
}) {
  const raw = fs.readFileSync(resultsPath, 'utf8');
  const parsed = JSON.parse(raw);
  const findings = Array.isArray(parsed?.findings) ? parsed.findings : [];
  const version = typeof parsed?.version === 'string' ? parsed.version : '0.3.0';

  if (sarifFile) {
    const sarifAbs = resolveContainedPath(cwd, sarifFile);
    if (!sarifAbs) {
      throw new Error(`Refusing SARIF output path outside repository root or through symlink: ${sarifFile}`);
    }
    fs.mkdirSync(path.dirname(sarifAbs), { recursive: true });
    fs.writeFileSync(sarifAbs, `${formatFindings(findings, { format: 'sarif', version })}\n`, 'utf8');
  }

  if (annotations) {
    const gh = formatFindings(findings, { format: 'github', version });
    if (gh) stdout(`${gh}\n`);
  }

  if (!sarifFile && !annotations) {
    stdout(`${formatFindings(findings, { format: 'text', version, quietSkipped: true })}\n`);
  }

  if (stepSummary && stepSummaryPath) {
    const md = formatFindings(findings, { format: 'markdown', version });
    fs.appendFileSync(stepSummaryPath, `${md}\n`, 'utf8');
  }
}

const isMain =
  process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const resultsPath = process.argv[2];
  if (!resultsPath) {
    process.stderr.write('render-action-outputs: missing results JSON path.\n');
    process.exit(2);
  }
  renderActionOutputs({
    resultsPath,
    cwd: process.cwd(),
    sarifFile: process.env.INPUT_SARIF_FILE ?? '',
    annotations: process.env.INPUT_ANNOTATIONS === 'true',
    stepSummary: process.env.INPUT_STEP_SUMMARY === 'true',
    stepSummaryPath: process.env.GITHUB_STEP_SUMMARY ?? '',
  });
}
