import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXIT_CLEAN, OperationalError, toPosixPath } from '../findings.mjs';
import { resolveContainedPath } from '../utils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_TEMPLATES_DIR = path.resolve(__dirname, '../../templates');

/** List all curated template IDs relative to templates/. */
export function listTemplateIds(templatesDir = DEFAULT_TEMPLATES_DIR) {
  if (!fs.existsSync(templatesDir)) return [];
  const results = [];
  function visit(dirAbs, relPrefix) {
    for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      const abs = path.join(dirAbs, entry.name);
      if (entry.isDirectory()) {
        visit(abs, rel);
      } else if (entry.isFile()) {
        results.push(toPosixPath(rel));
      }
    }
  }
  visit(templatesDir, '');
  return results.sort();
}

function defaultTargetForTemplate(id) {
  if (id.startsWith('root/')) return id.slice('root/'.length);
  if (id === 'governance/CODEOWNERS') return '.github/CODEOWNERS';
  if (id === 'governance/areas.yaml') return '.github/areas.yaml';
  if (id === 'governance/dependency-review.yml') return '.github/workflows/dependency-review.yml';
  if (id === 'governance/cargo-deny.toml') return 'deny.toml';
  if (id.startsWith('diataxis/')) return `docs/${id.slice('diataxis/'.length)}`;
  if (id.startsWith('licenses/')) return 'LICENSE';
  return path.posix.basename(id);
}

/** Copy a curated template into cwd with strict containment and BOM-free LF normalization. */
export function copyTemplateFile({
  templatesDir = DEFAULT_TEMPLATES_DIR,
  templateId,
  cwd,
  targetRel,
  force = false,
  skipExisting = false,
}) {
  const srcAbs = resolveContainedPath(templatesDir, templateId);
  if (!srcAbs || !fs.existsSync(srcAbs)) {
    if (skipExisting) return false;
    throw new OperationalError(`Template source not found: ${templateId}`);
  }
  const destAbs = resolveContainedPath(cwd, targetRel);
  if (!destAbs) {
    if (skipExisting) return false;
    throw new OperationalError(`Refusing template write outside repository root or through symlink: ${targetRel}`);
  }
  if (fs.existsSync(destAbs)) {
    if (skipExisting) return false;
    if (!force) {
      throw new OperationalError(`Target "${targetRel}" already exists. Pass --force to overwrite.`);
    }
  }
  fs.mkdirSync(path.dirname(destAbs), { recursive: true });
  const content = fs.readFileSync(srcAbs, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  fs.writeFileSync(destAbs, content, 'utf8');
  return true;
}

/** Execute `doc-guard template <list|add <id>> [--target <path>] [--force]`. */
export function runTemplateCommand(
  rest,
  options,
  { cwd, stdout, templatesDir = DEFAULT_TEMPLATES_DIR },
) {
  const action = rest[0] ?? 'list';
  const available = listTemplateIds(templatesDir);

  if (action === 'list') {
    if (options.format === 'json') {
      stdout(`${JSON.stringify(available, null, 2)}\n`);
    } else {
      stdout(`${available.join('\n')}\n`);
    }
    return EXIT_CLEAN;
  }

  if (action === 'add') {
    const id = rest[1];
    if (!id || !available.includes(id)) {
      throw new OperationalError(
        `Unknown template "${id ?? ''}". Run "doc-guard template list" to view available templates.`,
      );
    }
    const targetRel = options.target ? toPosixPath(options.target) : defaultTargetForTemplate(id);
    copyTemplateFile({
      templatesDir,
      templateId: id,
      cwd,
      targetRel,
      force: Boolean(options.force),
    });
    stdout(`doc-guard template: wrote ${targetRel} from ${id}\n`);
    return EXIT_CLEAN;
  }

  throw new OperationalError(`Unknown template action "${action}". Expected "list" or "add".`);
}
